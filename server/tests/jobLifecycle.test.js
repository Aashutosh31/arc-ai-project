'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Job = require('../models/Job');
const JobRun = require('../models/JobRun');
const planner = require('../services/TaskPlanner');
const jobs = require('../services/jobService');
const mongo = require('./helpers/disposableMongo');

const id = () => new mongoose.Types.ObjectId().toString();
const after = (date, ms) => new Date(date.getTime() + ms);

// Model fixtures preserve detached reads and evaluate predicates before writes.
// The same contract can run against guarded disposable Mongo instead.
function installFixtures(t) {
  const rows = new Map();
  const runs = [];
  const same = (a, b) => a == null || b == null ? a == b : String(a) === String(b);
  const matches = (row, query) => Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some((branch) => matches(row, branch));
    if (value?.$in) return value.$in.includes(row[key]);
    if (value?.$lt) return row[key] < value.$lt;
    if (value?.$lte) return row[key] != null && row[key] <= value.$lte;
    return same(row[key], value);
  });
  const query = (result) => {
    const q = { sort: () => q, limit: () => q, lean: async () => result, then: (fn) => Promise.resolve(result).then(fn) };
    return q;
  };
  const change = (filter, update) => {
    const row = [...rows.values()].find((candidate) => matches(candidate, filter));
    if (!row) return null;
    Object.assign(row, update.$set);
    for (const [key, amount] of Object.entries(update.$inc || {})) row[key] = (row[key] || 0) + amount;
    return { ...row };
  };
  t.mock.method(Job, 'create', async (data) => {
    const row = { ...data, _id: id() };
    rows.set(row._id, row);
    return { ...row };
  });
  t.mock.method(Job, 'find', (filter) => query([...rows.values()].filter((row) => matches(row, filter)).map((row) => ({ ...row }))));
  t.mock.method(Job, 'findOne', (filter) => query([...rows.values()].find((row) => matches(row, filter))));
  t.mock.method(Job, 'findById', (key) => query(rows.has(key) ? { ...rows.get(key) } : null));
  t.mock.method(Job, 'findOneAndUpdate', async (filter, update) => change(filter, update));
  t.mock.method(Job, 'updateOne', async (filter, update) => ({ matchedCount: change(filter, update) ? 1 : 0 }));
  t.mock.method(JobRun, 'create', async (data) => {
    const row = { ...data, _id: id() };
    runs.push(row);
    return { ...row };
  });
  t.mock.method(JobRun, 'find', (filter) => query(runs.filter((row) => matches(row, filter))));
  t.mock.method(JobRun, 'findOneAndUpdate', (filter, update) => {
    const row = runs.find((candidate) => matches(candidate, filter));
    return query(row ? Object.assign(row, update.$set) : null);
  });
}

test('cancel wins over unstarted claims, preserves admitted runs and scoped history', async (t) => {
  const realMongo = mongo.classifyMongoIntent() === 'explicit';
  if (realMongo) {
    const ctx = await mongo.openDisposableMongo({
      mongoose,
      allowCollections: [mongo.ANY_RUN_COLLECTION],
      connectOptions: { autoCreate: false, autoIndex: false }
    });
    t.after(() => mongo.closeDisposableMongo(ctx));
    await JobRun.createIndexes();
  } else {
    installFixtures(t);
  }
  const owner = { userId: id(), workspaceId: id() };
  const now = new Date();
  const target = await Job.create({
    ...owner, title: 'Local lifecycle fixture', status: 'ACTIVE',
    action: { type: 'reminder', reminderText: 'Synthetic reminder' },
    trigger: { type: 'schedule', cron: '0 * * * *', timezone: 'UTC' },
    nextRunAt: after(now, -5000)
  });
  const cancel = (job, actor = owner) => jobs.setStatus(String(job._id), 'cancel', actor);
  await assert.rejects(cancel(target, { ...owner, userId: id() }), { code: 'JOB_NOT_FOUND' });
  await assert.rejects(cancel(target, { ...owner, workspaceId: id() }), { code: 'JOB_NOT_FOUND' });
  await assert.rejects(cancel(target, { userId: owner.userId }), { code: 'JOB_NOT_FOUND' });

  const [claim] = await jobs.claimDueJobs(now, 'fixture-worker');
  assert.equal(String(claim.job._id), String(target._id));
  const results = await Promise.all([cancel(target), cancel(target)]);
  assert.equal(results[0].status, 'CANCELLED');
  assert.equal(+results[0].cancelledAt, +results[1].cancelledAt);
  assert.equal(await jobs.runJob(claim.job, { trigger: 'schedule', scheduledFor: claim.scheduledFor }), null);
  assert.deepEqual(await jobs.listRuns(String(target._id), owner), []);
  await assert.rejects(jobs.manualRun(String(target._id), owner), { code: 'JOB_NOT_RUNNABLE' });
  const reloaded = await jobs.getJob(String(target._id), owner);
  assert.equal(reloaded.status, 'CANCELLED');
  assert.equal(reloaded.nextRunAt, null);
  assert.deepEqual(await jobs.claimDueJobs(after(now, 86400000), 'another-worker'), []);

  const advancing = await Job.create({
    ...owner, title: 'Cancel during claim', status: 'ACTIVE',
    action: { type: 'reminder', reminderText: 'Never run' },
    trigger: { type: 'schedule', cron: '0 * * * *', timezone: 'UTC' },
    nextRunAt: after(now, -3000)
  });
  const update = Job.updateOne.bind(Job);
  const race = t.mock.method(Job, 'updateOne', async (query, updateFields) => {
    if (query.lockedBy === 'racing-worker') await cancel(advancing);
    return update(query, updateFields);
  });
  assert.deepEqual(await jobs.claimDueJobs(now, 'racing-worker'), []);
  assert.equal((await jobs.getJob(String(advancing._id), owner)).nextRunAt, null);
  race.mock.restore();

  const next = await Job.create({
    ...owner, title: 'Started fixture', status: 'ACTIVE',
    action: { type: 'reminder', reminderText: 'Already admitted' },
    trigger: { type: 'schedule', cron: '0 * * * *', timezone: 'UTC' },
    nextRunAt: after(now, -4000)
  });
  const finalize = jobs._finalizeRun.bind(jobs);
  t.mock.method(jobs, '_finalizeRun', async (...args) => {
    await cancel(next);
    return finalize(...args);
  });
  const completed = await jobs.manualRun(String(next._id), owner);
  assert.equal(completed.run.status, 'SUCCEEDED');
  assert.equal((await jobs.getJob(String(next._id), owner)).status, 'CANCELLED');
  assert.equal((await jobs.listRuns(String(next._id), owner))[0].status, 'SUCCEEDED');
  await assert.rejects(jobs.listRuns(String(next._id), { ...owner, workspaceId: id() }), { code: 'JOB_NOT_FOUND' });

  if (realMongo) {
    const execution = await planner.createPlan({ ...owner, steps: [{ tool: 'getTime' }], title: 'Scheduled execution' });
    await JobRun.create({
      ...owner, jobId: next._id, occurrenceKey: 'fixture:linked-run', status: 'FAILED', executionId: execution._id
    });
    const plans = await planner.listPlans(owner);
    assert.equal(plans[0].scheduledJob, true);
    assert.equal(plans[0].resumable, false);
    assert.equal(plans[0].schedulable, false);
    await assert.rejects(planner.resumePlan(execution.id, null, { userId: owner.userId }), /not found in this workspace/);
    await assert.rejects(planner.resumePlan(execution.id, null, owner), /Manage this run from its saved schedule/);
  }
});

test('task summaries expose only real checkpoints and supported schedules', () => {
  const row = { _id: id(), status: 'FAILED', steps: [] };
  assert.equal(planner.serializePlan(row).resumable, false);
  assert.equal(planner.serializePlan(row).schedulable, false);
  row.steps = [{ id: 'step-1', tool: 'getTime', status: 'FAILED' }];
  assert.equal(planner.serializePlan(row).resumable, true);
  assert.equal(planner.serializePlan(row).schedulable, false);
  row.status = 'COMPLETED';
  assert.equal(planner.serializePlan(row).schedulable, true);
  for (const tool of ['sendEmail', 'scheduleJob', 'unknownTool']) {
    assert.equal(planner.serializePlan({ ...row, steps: [{ tool }] }).schedulable, false, tool);
  }
});
