import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';
import { TranscriptScope, reconcileLatest } from '../src/lib/transcriptScope.js';
import { HistoryLoader, normalizeHistoryMessage } from '../src/lib/conversationHistory.js';

// Execute the actual providers and entry point handlers with synthetic local
// fetch/state, without starting the backend or contacting any service.
function hooks() {
  const slots = []; let cursor = 0;
  return {
    reset() { cursor = 0; },
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ||= { current: initial }; },
    useCallback: fn => fn, useMemo: fn => fn(), useEffect() {},
    createContext: () => ({}), useContext: () => ({}),
    createElement: (_, props) => props.value,
  };
}
async function provider(file, name, h, extras = {}) {
  let src = fs.readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '').replace(/export /g, '');
  const { code } = await transform(src, { loader: 'jsx' });
  const args = { React: h, ...h, TranscriptScope, normalizeHistoryMessage,
    useWorkspace: () => ({ activeWorkspaceId: 'synthetic-workspace' }),
    SocketContext: {}, API_URL: 'synthetic-local', ...extras };
  return Function(...Object.keys(args), `${code}; return ${name};`)(...Object.values(args));
}
for (const entry of ['../src/components/Sidebar.jsx', '../src/pages/DashboardPage.jsx']) {
  const h = hooks(); const Chat = await provider('../src/contexts/ChatContext.jsx', 'ChatProvider', h);
  const chat = () => { h.reset(); return Chat({}); };
  chat().activateConversation?.('old');
  chat().addMessage({ sender: 'user', text: 'synthetic old turn', clientTurnId: 'old-turn' });
  chat().appendBotChunk('synthetic prior stream');
  assert.equal(chat().messages.length, 2);
  const ch = hooks();
  const Conversation = await provider('../src/contexts/ConversationContext.jsx', 'ConversationProvider', ch, {
    useChat: chat, fetch: async () => ({ ok: true, json: async () => ({ _id: 'new' }) }),
  });
  ch.reset(); const context = Conversation({});
  const source = fs.readFileSync(new URL(entry, import.meta.url), 'utf8');
  const handler = source.match(/const handleNewChat = async \(\) => \{([\s\S]*?)\n  \};|const handleNewChat = async \(\) => \{([^\n]+)\};/);
  assert.ok(handler, `actual New Chat handler found: ${entry}`);
  const run = Function('createNewConversation', 'onClose', 'setSidebarDrawerOpen', `return async () => {${handler[1] || handler[2]}}`)(context.createNewConversation, () => {}, () => {});
  await run();
  assert.deepEqual(chat().messages, [], entry);
  chat().appendBotChunk('late prior chunk'); chat().finishBotStream();
  assert.deepEqual(chat().messages, [], 'prior stream cannot populate new conversation');
  assert.equal(chat().isStreaming, false);
  const loader = new HistoryLoader(async () => ({ messages: [], total: 0 }));
  chat().replaceMessages((await loader.loadLatest('new')).messages);
  assert.deepEqual(chat().messages, [], 'empty latest page');
  await assert.rejects(new HistoryLoader(async () => { throw Error('synthetic failure'); }).loadLatest('new'));
  assert.deepEqual(chat().messages, [], 'load failure leaves new transcript empty');
  chat().addMessage({sender: 'user', text: 'new optimistic', clientTurnId: 'new-turn'});
  const optimistic = chat().messages;
  chat().activateConversation('new');
  assert.deepEqual(chat().messages, optimistic, 'same conversation selection preserves optimistic turn');
  assert.deepEqual(reconcileLatest([], optimistic), optimistic);
  console.log(`PASS actual New Chat entry point: ${entry}`);
}
let release;
const loader = new HistoryLoader(id => id === 'old'
  ? new Promise(resolve => { release = resolve; })
  : Promise.resolve({ messages: [], total: 0 }));
const old = loader.loadLatest('old');
const rejected = assert.rejects(old, { code: 'STALE' });
await loader.loadLatest('new');
release({messages: [{_id: 'old-message', role: 'user', content: 'synthetic old'}], total: 1});
await rejected;
assert.equal(loader.conversationId, 'new');
const scope = new TranscriptScope(); scope.beginTurn('first');
assert.equal(scope.activate('created', true), false);
assert.equal(scope.acceptsStream(), true, 'first-turn adoption keeps stream');
assert.equal(scope.ownsTurn('first'), true);
scope.activate('other'); assert.equal(scope.ownsTurn('first'), false);
assert.deepEqual(reconcileLatest([{id:'durable',text:'canonical'}], [{id:'durable',clientTurnId:'t',text:'optimistic'}]), [{id:'durable',text:'canonical'}]);
console.log('PASS late history, first-turn adoption, optimistic deduplication');
