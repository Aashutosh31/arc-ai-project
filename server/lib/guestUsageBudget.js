const crypto = require('crypto');
const Counter = require('../models/GuestUsageCounter');
const DAILY_GUEST_PROVIDER_REQUEST_LIMIT = 200;
const GUEST_SESSIONS_PER_IP_HOUR = 5;
const GUEST_SESSIONS_PER_IP_DAY = 12;
let indexesReady;
const ensureIndexes = () => {
  if (!indexesReady) indexesReady = Counter.createIndexes();
  return indexesReady;
};

const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
const hourKey = (date = new Date()) => date.toISOString().slice(0, 13);
const ipKey = (ip) => crypto.createHmac('sha256', process.env.JWT_SECRET || 'arc-guest-throttle')
  .update(String(ip || 'unknown')).digest('hex').slice(0, 32);

async function reserve(key, limit, expiresAt) {
  await ensureIndexes();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await Counter.findOneAndUpdate({ key, count: { $lt: limit } },
      { $inc: { count: 1 } }, { new: true });
    if (current) return { allowed: true, remaining: Math.max(0, limit - current.count) };
    try {
      await Counter.create({ key, count: 1, expiresAt });
      return { allowed: true, remaining: limit - 1 };
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  return { allowed: false, remaining: 0 };
}

async function reserveGuestProviderRequest(now = new Date()) {
  const end = new Date(`${dayKey(now)}T00:00:00.000Z`); end.setUTCDate(end.getUTCDate() + 1);
  return reserve(`guest-provider:${dayKey(now)}`, DAILY_GUEST_PROVIDER_REQUEST_LIMIT, end);
}
async function reserveGuestSession(ip, now = new Date()) {
  const digest = ipKey(ip);
  const hourEnd = new Date(now); hourEnd.setUTCMinutes(0,0,0); hourEnd.setUTCHours(hourEnd.getUTCHours()+1);
  const dayEnd = new Date(`${dayKey(now)}T00:00:00.000Z`); dayEnd.setUTCDate(dayEnd.getUTCDate()+1);
  const hour = await reserve(`guest-session-hour:${hourKey(now)}:${digest}`, GUEST_SESSIONS_PER_IP_HOUR, hourEnd);
  if (!hour.allowed) return hour;
  const day = await reserve(`guest-session-day:${dayKey(now)}:${digest}`, GUEST_SESSIONS_PER_IP_DAY, dayEnd);
  if (!day.allowed) return day;
  return { allowed: true, remaining: Math.min(hour.remaining, day.remaining) };
}
async function refundGuestProviderRequest(now = new Date()) {
  await Counter.updateOne({ key: `guest-provider:${dayKey(now)}`, count: { $gt: 0 } }, { $inc: { count: -1 } });
}
module.exports = { reserve, reserveGuestProviderRequest, reserveGuestSession, refundGuestProviderRequest, DAILY_GUEST_PROVIDER_REQUEST_LIMIT, GUEST_SESSIONS_PER_IP_HOUR, GUEST_SESSIONS_PER_IP_DAY, dayKey, hourKey, ipKey };
