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
