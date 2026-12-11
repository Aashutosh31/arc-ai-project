const test = require('node:test');
const assert = require('node:assert/strict');
const weather = require('../tools/getWeather');
const ToolRecoveryManager = require('../services/ToolRecoveryManager');

test('weather 429 is explicit and terminal for this turn without retry', async (t) => {
  const original = global.fetch; let calls = 0;
  global.fetch = async () => { calls += 1; return { ok: false, status: 429 }; };
  t.after(() => { global.fetch = original; });
  const result = await weather.execute({ location: 'London' });
  assert.equal(calls, 1); assert.equal(result.status, 'rate_limited'); assert.equal(result.retryable, false);
  assert.match(result.error, /rate limited/i);
  const recovery = ToolRecoveryManager.classifyFailure({ toolName: 'getWeather', result });
  assert.equal(recovery.shouldRetry, false); assert.equal(recovery.shouldFallback, false);
});
