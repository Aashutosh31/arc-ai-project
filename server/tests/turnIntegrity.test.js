'use strict';

// Focused regressions for the current-thread / tool-evidence / voice-opt-in
// pass. Pure modules only — no Mongo, no provider, no network.

const test = require('node:test');
const assert = require('node:assert/strict');

const { isExplicitNoSave, shouldPersistDurableMemory } = require('../lib/memoryPolicy');
const { detectPublicReleaseIntent } = require('../lib/publicReleaseIntent');
const { detectLocalTimeIntent } = require('../lib/localTimeIntent');
const { classifyToolResult } = require('../lib/toolOutcome');
const { assembleBudgetedRequest } = require('../lib/llm/contextBudget');

test('explicit no-save suppresses durable memory without touching transcripts', () => {
  for (const text of [
    "Don't save this to memory. My current label is Finch-62.",
    'Do not remember this conversation.',
    'Keep this off the record.',
    'No guardes esto en memoria.',
  ]) {
    assert.equal(isExplicitNoSave(text), true, text);
    assert.equal(shouldPersistDurableMemory(text, true), false, text);
  }
  // Ordinary mentions of saving, and normal personal statements, still learn.
  assert.equal(shouldPersistDurableMemory('How do I save a file in Node?', true), true);
  assert.equal(shouldPersistDurableMemory('My current label is Finch-62.', true), true);
  // The existing preference still wins when learning is disabled.
  assert.equal(shouldPersistDurableMemory('ordinary turn', false), false);
});

test('public GitHub release intent requires an explicit repo and release wording', () => {
  assert.deepEqual(
    detectPublicReleaseIntent('What is the latest public GitHub release of Aashutosh31/webchat-system-design?'),
    { owner: 'Aashutosh31', repo: 'webchat-system-design', provider: 'github-public' },
  );
  assert.deepEqual(
    detectPublicReleaseIntent('latest github release of microsoft/vscode'),
    { owner: 'microsoft', repo: 'vscode', provider: 'github-public' },
  );
  assert.equal(detectPublicReleaseIntent('what version of python is current?'), null);
  assert.equal(detectPublicReleaseIntent('tell me about github actions'), null);
  assert.equal(detectPublicReleaseIntent('how do I create a release branch?'), null);
  assert.equal(detectPublicReleaseIntent('what is and/or'), null);
});

test('local time intent is narrow and never steals other actions', () => {
  assert.equal(detectLocalTimeIntent('What time is it?'), true);
  assert.equal(detectLocalTimeIntent("What's the date today?"), true);
  assert.equal(detectLocalTimeIntent('remind me at 5pm'), false);
  assert.equal(detectLocalTimeIntent('schedule a meeting tomorrow'), false);
  assert.equal(detectLocalTimeIntent('what is the weather today'), false);
  assert.equal(detectLocalTimeIntent('what time is it in New Delhi'), false);
});

test('tool outcome separates success, no data, and provider failure', () => {
  assert.equal(
    classifyToolResult('getWeather', JSON.stringify({ success: true, location: 'New Delhi', temperature: '31°C' })).status,
    'success',
  );
  const noData = classifyToolResult(
    'getWeather',
    JSON.stringify({ success: false, status: 'no_results', message: 'No matching location was found for: X.' }),
  );
  assert.equal(noData.status, 'no_results');
  assert.equal(noData.success, false);
  const failure = classifyToolResult(
    'getWeather',
    JSON.stringify({ success: false, error: 'weather provider returned HTTP 503' }),
  );
  assert.equal(failure.status, 'failed');
  assert.equal(classifyToolResult('getTime', JSON.stringify({ success: true, time: '10:00', date: '12/11/2026' })).summary, '10:00 · 12/11/2026');
});

test('current-thread precedence is injected whenever older recall is present', () => {
  const out = assembleBudgetedRequest({
    systemTemplate: 'SYS.__LONG_TERM_MEMORY_SLOT____RETRIEVAL_CONTEXT_SLOT__',
    baseUserText: 'What is the current label?',
    recentTurns: [],
    memoryDocs: [{ query: 'label', response: 'Pine-47', layer: 'episodic' }],
    factDocs: [{ fact: 'The user label is Pine-47', layer: 'semantic' }],
    ragItems: [],
    query: 'current label',
  });
  assert.match(out.systemPrompt, /CURRENT THREAD PRECEDENCE/);
  assert.match(out.systemPrompt, /override any conflicting older memory/);
});

test('speech output requires both the rollout flag and explicit voice mode', () => {
  const prevFlag = process.env.VOICE_SPEECH_OUTPUT_ENABLED;
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  const tts = require('../services/ttsService');
  try {
    delete process.env.VOICE_SPEECH_OUTPUT_ENABLED;
    assert.equal(tts.isServerTtsActive({ voiceMode: true }), false, 'default off');
    process.env.VOICE_SPEECH_OUTPUT_ENABLED = 'true';
    assert.equal(tts.isServerTtsActive({ voiceMode: false }), false, 'text chat stays silent');
    assert.equal(tts.isServerTtsActive({ voiceMode: true }), true, 'voice mode opts in');
    process.env.VOICE_SPEECH_OUTPUT_ENABLED = 'false';
    assert.equal(tts.isServerTtsActive({ voiceMode: true }), false);
  } finally {
    if (prevFlag === undefined) delete process.env.VOICE_SPEECH_OUTPUT_ENABLED;
    else process.env.VOICE_SPEECH_OUTPUT_ENABLED = prevFlag;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});
