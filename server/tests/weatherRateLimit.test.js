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

test('missing or automatic city asks a question without a fetch', async () => {
  for (const args of [{}, { location: 'auto' }, { location: 'near me' }]) {
    const result = await weather.execute(args, { fetcher: () => assert.fail('Unexpected geolocation request') });
    assert.equal(result.status, 'location_required');
    assert.match(result.error, /which city/i);
  }
});

test('weather distinguishes no data from a timeout and keeps Open-Meteo fixed', async () => {
  const requested = [];
  const noData = await weather.execute({ location: 'London' }, { fetcher: async (url, options) => {
    requested.push(new URL(url).hostname);
    assert.equal(options.redirect, 'error');
    return { ok: true, json: async () => ({}) };
  } });
  assert.deepEqual(requested, ['geocoding-api.open-meteo.com']);
  assert.equal(noData.status, 'no_results');
  const timeout = await weather.execute({ location: 'London' }, {
    fetcher: async () => { throw new DOMException('timeout', 'TimeoutError'); }
  });
  assert.equal(timeout.status, 'timeout');
});
