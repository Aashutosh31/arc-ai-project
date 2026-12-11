const test = require('node:test');
const assert = require('node:assert/strict');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const titles = require('../lib/conversationTitle');
const controller = require('../controllers/conversationController');
const access = require('../lib/conversationAccess');
const id = '111111111111111111111111', workspace = '222222222222222222222222';

test('accepted-message fallback, model success/failure/timeout, manual rename race and scoped reload', async () => {
  const originals = { find: Conversation.findOne, update: Conversation.findOneAndUpdate, list: Conversation.find,
    message: Message.findOne, immediate: global.setImmediate, sockets: global.connectedSockets };
  let row = { _id: id, userId: 'synthetic-a', workspaceId: workspace, title: 'New Conversation', titleRevision: 0 };
  const events = []; let foreign = 0; let scheduled;
  const match = query => Object.entries(query).every(([k,v]) => v && typeof v === 'object' && '$ne' in v ? row[k] !== v.$ne : row[k] === v);
  Conversation.findOne = async query => match(query) ? { ...row } : null;
  Conversation.findOneAndUpdate = async (query, update) => {
    if (!match(query)) return null;
    Object.assign(row, update.$set); row.titleRevision += update.$inc?.titleRevision || 0; return { ...row };
  };
  Message.findOne = query => { assert.equal(query.conversationId, id); return { sort: () => ({ lean: async () => ({content: 'Build a synthetic Android release'}) }) }; };
  global.setImmediate = fn => { scheduled = fn; };
  global.connectedSockets = new Map([['synthetic-a',new Set([{emit: (event,data) => events.push(data)}])],['synthetic-b',new Set([{emit:()=>foreign++}])]]);
  try {
    await titles.initialize('synthetic-b', id); assert.equal(row.title, 'New Conversation');
    await titles.initialize('synthetic-a', id);
    assert.equal(row.title, 'Build a synthetic Android release'); assert.equal(events.length,1); assert.ok(scheduled);
    const fallback = { ...row };
    await titles.enrich(fallback, 'synthetic', {generate: async()=>{throw Error('PRIVATE prompt token');}});
    assert.equal(row.title, fallback.title);
    await titles.enrich(fallback, 'synthetic', {generate: ()=>new Promise(()=>{}),timeoutMs:5});
    assert.equal(row.title, fallback.title);
    await titles.enrich(fallback, 'synthetic', {generate: async()=>({text:'Android release workflow'})});
    assert.equal(row.title, 'Android release workflow');
    let resolve; const late = titles.enrich({ ...row }, 'synthetic', {generate:()=>new Promise(r=>resolve=r)});
    let renamed;
    await controller.updateConversation({actor:{id:'synthetic-a',type:'user'},query:{},params:{conversationId:id},body:{workspaceId:workspace,title:'My manual name'}},
      {json: value=>renamed=value,status(){return this;}});
    assert.equal(renamed.titleSource,'manual');
    resolve({text:'Late model title'}); await late; assert.equal(row.title,'My manual name');
    assert.equal(foreign,0);
    assert.ok(events.every(e=>e.workspaceId===workspace));
    let listQuery;
    Conversation.find = query => {listQuery=query;return {sort:()=>({select:()=>({lean:async()=>[{...row}]})})};};
    let hydrated;
    await controller.getConversations({actor:{id:'synthetic-a'},query:{workspaceId:workspace}}, {json:x=>hydrated=x,status(){return this;}});
    assert.equal(listQuery.userId,'synthetic-a');assert.equal(listQuery.workspaceId,workspace);
    assert.equal(hydrated[0].title,'My manual name');
    assert.equal(await access.findOwnedConversation('synthetic-b',id,workspace),null);
    assert.equal(await access.findOwnedConversation('synthetic-a',id,'333333333333333333333333'),null);
    const denied = await access.resolveSocketConversation({socket:{actor:{id:'synthetic-b',type:'user'}},conversationId:id,workspaceId:workspace});
    assert.equal(denied.ok,false);
    assert.equal(titles.fallback('नया प्रोजेक्ट और रिलीज़'), 'नया प्रोजेक्ट और रिलीज़');
  } finally {
    Conversation.findOne=originals.find;Conversation.findOneAndUpdate=originals.update;Conversation.find=originals.list;
    Message.findOne=originals.message;global.setImmediate=originals.immediate;global.connectedSockets=originals.sockets;
  }
});
