const test = require('node:test');
const assert = require('node:assert/strict');
const TurnDelivery = require('../lib/turnDelivery');
const StreamingRuntime = require('../lib/llm/StreamingRuntime');
const { buildPayload } = require('../lib/messageFanout');
const fs = require('node:fs');
const path = require('node:path');

for (const mode of ['success', 'timeout', 'failure']) {
  test(`synthetic read-only webSearch turn: ${mode}`, async () => {
    const trace = []; const records = new Map(); let n = 0;
    const Message = {
      async create(data) { const doc = { _id: String(++n), ...data }; records.set(doc._id, doc); return doc; },
      async findOneAndUpdate(filter, update) {
        const doc = records.get(filter._id);
        doc.metadata.turnStatus = update.$set['metadata.turnStatus'];
        return doc;
      },
    };
    const socket = { emit(event, data) { trace.push({ event, data }); } };
    const delivery = new TurnDelivery({ Message, publish: doc => socket.emit('conversation.message.appended', buildPayload('synthetic', doc)) });
    trace.push({ event: 'submit' });
    const user = await Message.create({ conversationId: 'synthetic', role: 'user', content: 'Look up synthetic documentation', metadata: {turnStatus: 'pending'} });
    delivery.bind(Promise.resolve(user));
    assert.equal(user.metadata.turnStatus, 'pending');
    // Entire tool and model boundary is mocked: no network, credentials or DB.
    const webSearch = async () => {
      trace.push({ event: 'tool:start' });
      if (mode !== 'success') throw Object.assign(Error(mode), {code: mode === 'timeout' ? 'ETIMEDOUT' : 'LOOKUP_FAILED'});
      return {results: [{title: 'Synthetic source', url: 'https://example.invalid/source'}]};
    };
    let evidence; let status;
    try { evidence = await webSearch(); status = 'success'; }
    catch (error) { evidence = {error: error.code}; status = 'failed'; }
    trace.push({ event: 'tool:complete', status });
    const toolCalls = [{toolName: 'webSearch', input: {summary: 'synthetic documentation'}, output: evidence, status}];
    const modelText = mode === 'success' ? 'The synthetic lookup is complete.' : 'The lookup failed. Please retry.';
    async function* model() { yield {text: modelText}; }
    const content = await new StreamingRuntime().consume(model(), socket);
    const assistant = await Message.create({conversationId:'synthetic',role:'ai',content,toolCalls,metadata:{streaming:false}});
    socket.emit('ai:assistant:finalized', buildPayload('synthetic', assistant));
    delivery.complete(toolCalls); await delivery.settle();
    assert.equal(user.metadata.turnStatus, mode === 'success' ? 'completed' : 'failed');
    assert.equal(assistant.content, modelText);
    assert.ok(!assistant.content.includes('example.invalid'));
    assert.deepEqual(assistant.toolCalls[0].output, evidence);
    const payload = trace.find(e => e.event === 'ai:assistant:finalized').data;
    assert.equal(payload.message.content, modelText);
    assert.equal(payload.message.toolCalls[0].status, status);
    assert.ok(trace.findIndex(e => e.event === 'tool:complete') < trace.findIndex(e => e.event === 'ai:assistant:finalized'));
    console.log(trace.map(e => e.event).join(' -> '));
  });
}
test('outer generation failure cannot mark the saved prompt completed', async () => {
  let status;
  const delivery = new TurnDelivery({Message:{findOneAndUpdate:async ({ _id: id }, update) => {status=update.$set['metadata.turnStatus'];return {_id:id};}},publish:()=>{}});
  delivery.bind(Promise.resolve({_id:'user'})); await delivery.settle();
  assert.equal(status,'failed');
});

test('explicit Stop persists cancelled, never a generic failure', async () => {
  let status;
  const delivery = new TurnDelivery({Message:{findOneAndUpdate:async ({ _id: id }, update) => {status=update.$set['metadata.turnStatus'];return {_id:id};}},publish:()=>{}});
  delivery.bind(Promise.resolve({_id:'user'}));
  // The abort path first marks failure, then the intentional stop wins.
  delivery.status = 'failed';
  delivery.stop();
  await delivery.settle();
  assert.equal(status, 'cancelled');
});

test('late completion cannot override an explicit Stop', () => {
  const delivery = new TurnDelivery({ Message: { findOneAndUpdate: async () => ({}) }, publish: () => {} });
  delivery.stop();
  // A late provider round must never rewrite the outcome after abort.
  delivery.complete([{ status: 'success' }]);
  assert.equal(delivery.status, 'cancelled');
});
test('actual AIService wires detached pending write, final persistence and failure settlement', () => {
  const source = fs.readFileSync(path.join(__dirname,'../services/AIService.js'),'utf8');
  assert.match(source,/metadata: TurnDelivery.pendingMetadata\(\)/);
  assert.match(source,/turnDelivery.bind\(userWrite\)/);
  assert.match(source,/turnDelivery.complete\(storedToolCalls\)/);
  assert.match(source,/finally \{\s*await settleTurn\(\)/);
  assert.match(source,/state: 'failed'/);
});

test('actual webSearch tool succeeds or reports timeout/failure with mocked fetch only', async () => {
  const tool = require('../tools/webSearch');
  const originalFetch = global.fetch;
  try {
    for (const mode of ['success', 'timeout', 'failure']) {
      global.fetch = async (url, options) => {
        assert.ok(options.signal instanceof AbortSignal);
        if (mode === 'timeout') throw Object.assign(Error('Synthetic timeout'), {name:'TimeoutError'});
        if (mode === 'failure') return {ok:false,status:503};
        return {ok:true,json:async()=>({query:{search:[{title:'Synthetic title',snippet:'Synthetic <b>evidence</b>'}]}})};
      };
      const result = await tool.execute({query:'synthetic'}, {});
      assert.equal(result.success,mode === 'success');
      const evidence = TurnDelivery.searchEvidence(JSON.stringify(result));
      assert.equal(evidence.success,mode === 'success');
      if (mode === 'success') assert.equal(evidence.summary,'Synthetic evidence');
      else assert.ok(evidence.error);
    }
  } finally { global.fetch = originalFetch; }
});

test('reconnecting and duplicate settlement cannot publish a second terminal outcome', async () => {
  const user = { _id: 'turn', role: 'user', metadata: { turnStatus: 'pending' } };
  const publications = [];
  const db = {
    async findOneAndUpdate(filter, update) {
      assert.equal(filter['metadata.turnStatus'], 'pending');
      if (filter._id !== user._id || user.metadata.turnStatus !== 'pending') return null;
      user.metadata.turnStatus = update.$set['metadata.turnStatus'];
      return user;
    }
  };
  const makeDelivery = () => {
    const delivery = new TurnDelivery({ Message: db, publish: doc => publications.push(doc.metadata.turnStatus) });
    delivery.bind(Promise.resolve(user));
    return delivery;
  };
  const original = makeDelivery();
  await Promise.all([original.settle(), original.settle()]);
  const reconnected = makeDelivery();
  reconnected.complete();
  await reconnected.settle();
  assert.deepEqual(publications, ['failed']);
  assert.equal(user.metadata.turnStatus, 'failed');
});

test('a superseded response emits no late terminal chunk', async () => {
  const events = [];
  async function* provider() {
    yield { text: 'first' };
    throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
  }
  let current = true;
  const socket = { emit(event, payload) { events.push(payload); current = false; } };
  await assert.rejects(new StreamingRuntime().consume(provider(), socket, null, null, { shouldEmit: () => current }),
    { name: 'TimeoutError' });
  assert.equal(events.length, 1);
  assert.equal(events[0].isFinal, false);
});

test('non-cooperative provider promises and streams stop waiting at the deadline', async () => {
  const { waitForSignal, boundedStream } = require('../lib/waitForSignal');
  const never = () => new Promise(() => {});
  const request = new AbortController();
  const pending = waitForSignal(never, request.signal);
  request.abort(new DOMException('fixture deadline', 'TimeoutError'));
  await assert.rejects(pending, { name: 'TimeoutError' });

  const stream = new AbortController();
  const source = { [Symbol.asyncIterator]: () => ({ next: never, return: async () => ({ done: true }) }) };
  const reading = boundedStream(source, stream.signal).next();
  stream.abort(new DOMException('fixture stream deadline', 'TimeoutError'));
  await assert.rejects(reading, { name: 'TimeoutError' });
});
