const test=require('node:test');const assert=require('node:assert/strict');
const Workspace=require('../models/Workspace');const Conversation=require('../models/Conversation');
const Message=require('../models/Message');const Runtime=require('../services/WorkspaceRuntimeManager');
test('default-workspace migration selects only authenticated owner conversations, never all messages',async()=>{
  const models=[Conversation,Message,require('../models/AIMemory'),require('../models/UserFact'),require('../models/Execution')];
  const original={save:Workspace.prototype.save,find:Conversation.find,immediate:global.setImmediate,updates:models.map(m=>m.updateMany)};
  let background;const messages=[{conversationId:'a',workspaceId:null},{conversationId:'b',workspaceId:null}];
  Workspace.prototype.save=async function(){return this;};global.setImmediate=fn=>background=fn;
  Conversation.find=query=>{assert.equal(query.userId,'111111111111111111111111');assert.deepEqual(query.workspaceId,{$in:[null,undefined]});return {distinct:async()=>['a']};};
  models.forEach(m=>m.updateMany=async()=>({modifiedCount:0}));
  Message.updateMany=async(query,update)=>{
    assert.deepEqual(query.conversationId,{$in:['a']});assert.equal(query.$or,undefined);
    for(const m of messages)if(query.conversationId.$in.includes(m.conversationId))m.workspaceId=update.$set.workspaceId;
  };
  try{
    await new Runtime({logger:{info(){},warn(){}}}).createDefaultWorkspace('111111111111111111111111');await background();
    assert.ok(messages[0].workspaceId);assert.equal(messages[1].workspaceId,null);
  }finally{Workspace.prototype.save=original.save;Conversation.find=original.find;global.setImmediate=original.immediate;models.forEach((m,i)=>m.updateMany=original.updates[i]);}
});
