import assert from 'node:assert/strict';
import { reconcileLatest } from '../src/lib/transcriptScope.js';
const history = [
  { id: 'assistant-1', sender: 'ai', text: 'Stopped answer', turnStatus: 'cancelled' },
  { id: 'assistant-1', sender: 'ai', text: 'Stale pending echo', turnStatus: 'pending' },
];
const current = [
  { id: 'assistant-1', sender: 'ai', text: 'Stopped answer', turnStatus: 'cancelled' },
  { id: null, clientTurnId: 'live-1', sender: 'user', text: 'new turn', turnStatus: 'pending' },
];
const actual = reconcileLatest(history, current);
assert.equal(actual.length, 2, 'duplicate persisted assistant is folded and the valid optimistic turn stays');
assert.equal(actual[0].turnStatus, 'cancelled', 'late pending history cannot revive a stopped turn');
assert.equal(actual[1].clientTurnId, 'live-1');
console.log('PASS history hydration folds duplicate bubbles and preserves stopped status');

const { readFileSync } = await import('node:fs');
const { runInNewContext } = await import('node:vm');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const startup = html.match(/<script>\s*([\s\S]*?startup-recovery[\s\S]*?)<\/script>/)?.[1];
assert.ok(startup, 'HTML owns recovery before the entry module loads');
assert.ok(html.indexOf(startup) < html.indexOf('type="module"'));
const recovery = { hidden: true };
let onError;
let reloads = 0;
const storage = new Map();
runInNewContext(startup, {
  window: { addEventListener(type, callback, capture) {
    assert.equal(type, 'error'); assert.equal(capture, true); onError = callback;
  } },
  document: { readyState: 'complete', getElementById: () => recovery },
  sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  location: { reload: () => { reloads++; } },
});
onError({ target: { tagName: 'IMG' } });
assert.equal(recovery.hidden, true);
const moduleError = { target: { tagName: 'SCRIPT', type: 'module' } };
onError(moduleError);
assert.equal(reloads, 1);
recovery.hidden = true;
onError(moduleError);
assert.equal(reloads, 1);
assert.equal(recovery.hidden, false);
console.log('PASS startup module failure reloads once and leaves a visible fallback');
