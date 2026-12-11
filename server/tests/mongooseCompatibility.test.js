'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const id = () => new mongoose.Types.ObjectId();
const fixtures = {
  Job: {userId:id(),title:'Fixture job'},
  Message: {conversationId:id(),role:'user',content:'Fixture prompt'},
  Execution: {userId:id(),title:'Fixture execution'},
  Conversation: {userId:id()},
  Workspace: {owner:id(),name:'Fixture workspace'},
  OperatorPolicy: {key:'fixture-policy'},
};
for (const [name, data] of Object.entries(fixtures)) {
  test(`${name} save validates, runs timestamp middleware and reaches persistence`, async () => {
    const Model = require(`../models/${name}`);
    const insert = Model.collection.insertOne;
    let stored;
    Model.collection.insertOne = async record => {
      stored = record;
      return {acknowledged:true,insertedId:record._id};
    };
    try {
      const doc = new Model({...data,updatedAt:new Date(0)});
      await doc.save();
      assert.ok(stored);
      assert.ok(stored.updatedAt.getTime() > 0);
      assert.equal(doc.isNew,false);
    } finally { Model.collection.insertOne = insert; }
  });
}
