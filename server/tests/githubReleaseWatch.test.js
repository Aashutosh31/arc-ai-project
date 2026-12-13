const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const provider = require('../lib/jobs/githubRelease');
const service = require('../services/jobService');
const Job = require('../models/Job');
const JobRun = require('../models/JobRun');
const config = {provider:'github-public',owner:'fixture-org',repo:'fixture-repo',approved:true};
const fixtures = {
  repo:{private:false,visibility:'public'},
  first:{id:101,tag_name:'v1.0.0',draft:false,prerelease:false},
  next:{id:102,tag_name:'v1.1.0',draft:false,prerelease:false},
};

test('fixed provider rejects URLs, alternate providers, missing approval and private repos', async () => {
  for (const patch of [{approved:false},{provider:'custom'},{repo:'https://elsewhere.invalid/x'},{owner:'a/b'},{repo:'..'}])
    assert.throws(()=>provider.validate({...config,...patch}));
  assert.equal(provider.scope().ok,true);
  await assert.rejects(provider.observe(config,async()=>({ok:true,json:async()=>({private:true})})),/public/);
  let calls=[];
  const release = await provider.observe(config,async(url,options)=>{
    calls.push({url,options});
    return {ok:true,status:200,json:async()=>url.endsWith('/latest') ? fixtures.first : fixtures.repo};
  });
  assert.equal(release.id,'101');
  assert.deepEqual(calls.map(c=>c.url),['https://api.github.com/repos/fixture-org/fixture-repo','https://api.github.com/repos/fixture-org/fixture-repo/releases/latest']);
  assert.ok(calls.every(c=>c.options.method==='GET' && c.options.redirect==='error' && !c.options.headers.Authorization));
});

test('actual jobService fixture runs: baseline, unchanged, one new alert, duplicate, failures retain baseline', async () => {
  const originals = {observe:provider.observe,create:JobRun.create,findOne:JobRun.findOne,
    find:Job.findById,admit:Job.findOneAndUpdate,update:Job.updateOne,finalize:service._finalizeRun};
  const job = {_id:new mongoose.Types.ObjectId(),userId:new mongoose.Types.ObjectId(),workspaceId:null,
    status:'ACTIVE',title:'Fixture releases',riskCeiling:'read',releaseBaseline:null,
    action:{type:'releaseWatch',releaseWatch:config,steps:[]}};
  const runs = new Map(); const alerts=[]; let observation=fixtures.first; let failure=false;
  provider.observe=async()=>{if(failure)throw Error('Fixture timeout');return {id:String(observation.id),tag:observation.tag_name};};
  JobRun.create=async data=>{
    if(runs.has(data.occurrenceKey))throw Object.assign(Error('duplicate'),{code:11000});
    const run={...data,_id:new mongoose.Types.ObjectId()};runs.set(data.occurrenceKey,run);return run;
  };
  JobRun.findOne=query=>({lean:async()=>runs.get(query.occurrenceKey)});
  Job.findById=()=>({lean:async()=>({...job})});
  Job.findOneAndUpdate=async (query) => {
    assert.equal(query._id, job._id);
    assert.equal(query.userId, job.userId);
    assert.equal(query.status, 'ACTIVE');
    return { ...job };
  };
  Job.updateOne=async(query,update)=>{
    if(update.$inc) return {modifiedCount:1};
    if(job.releaseBaseline!==query.releaseBaseline)return {modifiedCount:0};
    job.releaseBaseline=update.$set.releaseBaseline;return {modifiedCount:1};
  };
  service._finalizeRun=async(j,run,outcome)=>{
    if(outcome.notify)alerts.push(outcome.summary);
    Object.assign(run,outcome);return {runId:String(run._id),...outcome};
  };
  const run=(hour)=>service.beginRun(job,{trigger:'schedule',scheduledFor:new Date(`2026-12-11T${hour}:00:00Z`)});
  try {
    await run('01');assert.equal(job.releaseBaseline,'101');assert.equal(alerts.length,0);
    await run('02');assert.equal(alerts.length,0);
    observation=fixtures.next;
    await Promise.all([run('03'),run('04')]);assert.equal(alerts.length,1);assert.equal(job.releaseBaseline,'102');
    assert.equal((await run('03')).duplicate,true);assert.equal(alerts.length,1);
    await run('05');assert.equal(alerts.length,1);
    failure=true;const failed=await run('06');assert.equal(failed.run.status,'FAILED');
    assert.equal(job.releaseBaseline,'102');assert.equal(alerts.length,1);
    failure=false;await run('07');assert.equal(alerts.length,1);
    observation={id:103,tag_name:'v1.2.0'};
    const finalize=service._finalizeRun;
    let failOnce=true;
    service._finalizeRun=async(...args)=>{
      if(failOnce){failOnce=false;throw Error('Fixture durable-finalization failure');}
      return finalize(...args);
    };
    const persistFailed=await run('09');assert.equal(persistFailed.run.status,'FAILED');
    assert.equal(job.releaseBaseline,'102');assert.equal(alerts.length,1);
    service._finalizeRun=finalize;
    job.action.releaseWatch={...config,approved:false};
    const blocked=await run('08');assert.equal(blocked.run.status,'FAILED');assert.equal(job.releaseBaseline,'102');
  } finally {
    provider.observe=originals.observe;JobRun.create=originals.create;JobRun.findOne=originals.findOne;
    Job.findById=originals.find;Job.findOneAndUpdate=originals.admit;Job.updateOne=originals.update;service._finalizeRun=originals.finalize;
  }
});

test('creation retains signed-in identity, explicit approval, read-only scope and job limit checks',async()=>{
  const params={userId:'guest_fixture',trigger:{type:'schedule',cron:'0 * * * *',timezone:'UTC'},actionType:'releaseWatch',releaseWatch:config};
  await assert.rejects(service._prepareJob(params),{code:'GUEST_NOT_ALLOWED'});
  await assert.rejects(service._prepareJob({...params,userId:'fixture-user',releaseWatch:{...config,approved:false}}),/approval/);
  const count=Job.countDocuments;Job.countDocuments=async()=>0;
  try {
    const prepared=await service._prepareJob({...params,userId:'fixture-user'});
    assert.equal(prepared.riskCeiling,'read');assert.equal(prepared.action.type,'releaseWatch');
    assert.equal(prepared.action.releaseWatch.provider,'github-public');
    Job.countDocuments=async()=>25;
    await assert.rejects(service._prepareJob({...params,userId:'fixture-user'}),{code:'TOO_MANY_JOBS'});
  }finally{Job.countDocuments=count;}
});

test('existing getJob ownership and workspace boundary remains enforced',async()=>{
  const find=Job.findOne;
  const id=new mongoose.Types.ObjectId().toString();
  const workspace=new mongoose.Types.ObjectId().toString();
  const owner='fixture-owner';
  Job.findOne=async query=>query.userId===owner ? {_id:id,userId:owner,workspaceId:workspace} : null;
  try{
    await assert.rejects(service.getJob(id,{userId:'other',workspaceId:workspace}),{code:'JOB_NOT_FOUND'});
    await assert.rejects(service.getJob(id,{userId:owner,workspaceId:null}),{code:'JOB_NOT_FOUND'});
    assert.equal((await service.getJob(id,{userId:owner,workspaceId:workspace})).userId,owner);
  }finally{Job.findOne=find;}
});

test('quiet JobRun completion is read and emits no alert; changed completion emits once',async()=>{
  const notifier=require('../lib/jobs/notifier');
  const originals={update:JobRun.findOneAndUpdate,find:Job.findById,
    apply:service._applyJobOutcome,release:service._releaseLease,notification:notifier.jobNotification};
  let written;const alerts=[];const finished=new Set();
  JobRun.findOneAndUpdate=(query,update)=>({lean:async()=>{
    assert.equal(query.status,'RUNNING');assert.equal(query.userId,'owner');
    if(finished.has(query._id))return null;finished.add(query._id);
    written={_id:query._id,...update.$set};return written;
  }});
  Job.findById=()=>({lean:async()=>null});
  service._applyJobOutcome=async()=>{};service._releaseLease=async()=>{};
  notifier.jobNotification=(user,payload)=>alerts.push(payload);
  const job={_id:'fixture',userId:'owner',title:'Releases',notifyOn:{success:true}};
  try{
    await service._finalizeRun(job,{_id:'quiet'},{status:'SUCCEEDED',notify:false});
    assert.equal(written.notificationRead,true);assert.equal(alerts.length,0);
    await service._finalizeRun(job,{_id:'change'},{status:'SUCCEEDED',notify:true});
    assert.equal(written.notificationRead,false);assert.equal(alerts.length,1);
    await service._finalizeRun(job,{_id:'change'},{status:'SUCCEEDED',notify:true});
    assert.equal(alerts.length,1);
  }finally{
    JobRun.findOneAndUpdate=originals.update;Job.findById=originals.find;
    service._applyJobOutcome=originals.apply;service._releaseLease=originals.release;
    notifier.jobNotification=originals.notification;
  }
});


test('watch creation rejects another account workspace before scheduling or lookup',async()=>{
  const Workspace=require('../models/Workspace');const original=Workspace.exists;
  const count=Job.countDocuments;Job.countDocuments=async()=>0;
  const workspaceId=new mongoose.Types.ObjectId().toString();
  Workspace.exists=async query=>query.owner==='owner' && query._id===workspaceId ? {_id:workspaceId} : null;
  const params={workspaceId,trigger:{type:'schedule',cron:'0 * * * *',timezone:'UTC'},actionType:'releaseWatch',releaseWatch:config};
  try {
    await assert.rejects(service._prepareJob({...params,userId:'other'}),{code:'WORKSPACE_NOT_FOUND'});
    assert.equal((await service._prepareJob({...params,userId:'owner'})).workspaceId,workspaceId);
  }finally{Workspace.exists=original;Job.countDocuments=count;}
});
