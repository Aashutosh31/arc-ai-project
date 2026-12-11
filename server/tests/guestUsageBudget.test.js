const test = require('node:test');
const assert = require('node:assert/strict');
const Counter = require('../models/GuestUsageCounter');
const GuestSession = require('../models/GuestSession');
const budget = require('../lib/guestUsageBudget');

test('shared guest provider budget is atomic across identities and concurrent requests', async (t) => {
  const rows = new Map();
  const original = { createIndexes: Counter.createIndexes, findOneAndUpdate: Counter.findOneAndUpdate, create: Counter.create, findOne: Counter.findOne };
  Counter.createIndexes = async () => {};
  Counter.findOneAndUpdate = async (filter, update) => {
    const row = rows.get(filter.key);
    if (!row || !(row.count < filter.count.$lt)) return null;
    row.count += update.$inc.count;
    return { ...row };
  };
  Counter.create = async row => {
    if (rows.has(row.key)) throw Object.assign(new Error('duplicate'), { code: 11000 });
    rows.set(row.key, { ...row }); return row;
  };
  Counter.findOne = key => ({ lean: async () => rows.get(key.key) || null });
  t.after(() => Object.assign(Counter, original));
  const now = new Date('2026-12-12T08:00:00Z');
  const requests = Array.from({ length: 240 }, (_, i) => ({ identity: `guest_${i % 17}`, request: budget.reserveGuestProviderRequest(now) }));
  const results = await Promise.all(requests.map(x => x.request));
  assert.equal(results.filter(x => x.allowed).length, budget.DAILY_GUEST_PROVIDER_REQUEST_LIMIT);
  assert.equal(results.filter(x => !x.allowed).length, 240 - budget.DAILY_GUEST_PROVIDER_REQUEST_LIMIT);
  assert.equal(rows.get(`guest-provider:${budget.dayKey(now)}`).count, budget.DAILY_GUEST_PROVIDER_REQUEST_LIMIT);
});

test('guest session creation throttle is shared by IP and independent across IPs', async (t) => {
  const rows = new Map();
  const original = { createIndexes: Counter.createIndexes, findOneAndUpdate: Counter.findOneAndUpdate, create: Counter.create, findOne: Counter.findOne };
  Counter.createIndexes = async () => {};
  Counter.findOneAndUpdate = async (filter, update) => {
    const row = rows.get(filter.key);
    if (!row || !(row.count < filter.count.$lt)) return null;
    row.count += update.$inc.count; return { ...row };
  };
  Counter.create = async row => { if (rows.has(row.key)) throw Object.assign(new Error('duplicate'), { code: 11000 }); rows.set(row.key, { ...row }); return row; };
  Counter.findOne = key => ({ lean: async () => rows.get(key.key) || null });
  t.after(() => Object.assign(Counter, original));
  const now = new Date('2026-12-12T08:00:00Z');
  const sameIp = await Promise.all(Array.from({ length: 12 }, () => budget.reserveGuestSession('203.0.113.10', now)));
  assert.equal(sameIp.filter(x => x.allowed).length, budget.GUEST_SESSIONS_PER_IP_HOUR);
  assert.equal((await budget.reserveGuestSession('203.0.113.11', now)).allowed, true);
});

test('guest credits debit atomically with no negative balance', async (t) => {
  let creditsRemaining = 12;
  const original = { findOneAndUpdate: GuestSession.findOneAndUpdate, exists: GuestSession.exists, findOne: GuestSession.findOne };
  GuestSession.findOneAndUpdate = async (filter, update) => {
    if (creditsRemaining < filter.creditsRemaining.$gte) return null;
    creditsRemaining += update.$inc.creditsRemaining; return { creditsRemaining };
  };
  GuestSession.exists = async () => true;
  GuestSession.findOne = () => ({ select: () => ({ lean: async () => ({ creditsRemaining }) }) });
  t.after(() => Object.assign(GuestSession, original));
  const { consumeCredits } = require('../services/creditService');
  const attempts = await Promise.all(Array.from({ length: 20 }, () => consumeCredits('guest_fixture', 1, 'fixture')));
  assert.equal(attempts.filter(x => x.success).length, 12);
  assert.equal(creditsRemaining, 0);
});
