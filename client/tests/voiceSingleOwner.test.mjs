// JARVIS Voice — regression: one assistant response produces exactly ONE voice.
//
// Two playback engines exist by design (the server synthesizes the same text
// on both channels so old clients keep working):
//   - legacy-server  : `ai:tts:audio` base64 WAV -> HTMLAudioElement queue
//   - streaming-server: `voice:tts:audio` PCM16 -> shared AudioWorklet
//   - browser        : speechSynthesis (the `browser` TTS mode fallback)
// The invariant under test: ONE response -> ONE owner -> ONE active playback.
//
// Each case asserts the number of SIMULTANEOUSLY audible engines, tracked by
// instrumented engine fakes, while the real decision logic
// (src/audio/voiceOwnership.js) is imported and exercised unmodified.
//
// The handler bodies below are a faithful transcription of the current
// src/hooks/useSocket.js listeners; `useState`/`React` are not required because
// only the arbitration decisions matter here.

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createVoiceOwnership } from '../src/audio/voiceOwnership.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const passed = [];
const failed = [];

const test = async (name, fn) => {
  try {
    await fn();
    passed.push(name);
    console.log('  PASS ', name);
  } catch (err) {
    failed.push(name);
    console.log('  FAIL ', name, '\n         ', err && err.message);
  }
};

// ---------------------------------------------------------------------------
// Instrumented engines. `audible` is the set of currently-sounding sources.
// ---------------------------------------------------------------------------
const makeRig = () => {
  const rig = {
    audible: new Set(),
    opens: { legacy: 0, worklet: 0, browser: 0 },
    ownership: createVoiceOwnership(),
    ttsMode: 'browser',
    ttsResponseId: null,
    workletStreaming: false,
    browserSpeaking: false,
    trace: [],
  };

  rig.legacy = {
    // enqueueSegment() -> new window.Audio(url).play() — audible immediately.
    play() {
      rig.opens.legacy += 1;
      rig.audible.add('legacy-server');
      rig.trace.push('legacy.play');
    },
    // resetAudio(): stop current + drop queue + drop preload
    reset() {
      if (rig.audible.delete('legacy-server')) rig.trace.push('legacy.stop');
    },
  };

  rig.worklet = {
    // `engine.startStream(id)` only ARMS the engine. Nothing is audible yet:
    // the worklet holds audio behind a pre-roll, which is exactly why a legacy
    // WAV segment can already be open when the first chunk arrives (see the
    // race documented in src/audio/voiceOwnership.js).
    startStream() {
      rig.workletStreaming = true;
      rig.opens.worklet += 1;
      rig.trace.push('worklet.arm');
    },
    // A PCM chunk was accepted. `staged` = behind the pre-roll (not audible);
    // `played` = pre-roll elapsed, now audible.
    ingest({ becomesAudible = true } = {}) {
      if (!rig.workletStreaming) return 'ignored';
      if (!becomesAudible) {
        rig.trace.push('worklet.stage');
        return 'staged';
      }
      rig.audible.add('streaming-server');
      rig.trace.push('worklet.chunk');
      return 'played';
    },
    endStream() {
      rig.workletStreaming = false;
      rig.audible.delete('streaming-server');
      rig.trace.push('worklet.end');
    },
    cancelStream() {
      rig.workletStreaming = false;
      rig.audible.delete('streaming-server');
      rig.trace.push('worklet.cancel');
    },
  };

  rig.browser = {
    speak() {
      rig.opens.browser += 1;
      rig.audible.add('browser-speechSynthesis');
      rig.trace.push('browser.speak');
    },
    stop() {
      if (rig.audible.delete('browser-speechSynthesis')) rig.trace.push('browser.stop');
    },
  };

  // ---- current useSocket.js listeners, transcribed ----

  rig.onMode = (mode, responseId = null) => {
    // Mirrors the real handler: a repeat announcement for the response we are
    // ALREADY playing is ignored; a new responseId (or an id-less announcement
    // from an older server) takes the hard reset path.
    if (responseId && responseId === rig.ttsResponseId) {
      rig.trace.push('ai:tts:mode:dup-ignored');
      return;
    }
    rig.ttsResponseId = responseId || null;
    rig.legacy.reset();
    rig.ownership.reset();
    rig.worklet.cancelStream();
    rig.browser.stop();
    rig.ttsMode = mode === 'server' ? 'server' : 'browser';
    rig.trace.push('ai:tts:mode');
  };

  rig.onWav = (seg) => {
    if (rig.ttsMode !== 'server') return;
    if (seg.isFinal) return;
    if (!rig.ownership.legacyShouldPlay()) return;
    rig.legacy.play();
    rig.ownership.markLegacyLive();
    rig.trace.push('ai:tts:audio');
  };

  rig.onStart = () => {
    rig.ownership.beginStream();
    rig.worklet.startStream();
    rig.trace.push('voice:tts:start');
  };

  rig.onPcm = ({ becomesAudible = true } = {}) => {
    const result = rig.worklet.ingest({ becomesAudible });
    if (result === 'played' || result === 'staged') {
      const { preemptLegacy } = rig.ownership.onWorkletChunk();
      if (preemptLegacy) rig.legacy.reset();
    }
    rig.trace.push('voice:tts:audio');
  };

  rig.onEnd = () => {
    rig.worklet.endStream();
    rig.ownership.endStream();
    rig.trace.push('voice:tts:end');
  };

  rig.onCancel = () => {
    rig.ownership.reset();
    rig.worklet.cancelStream();
    rig.legacy.reset();
    rig.browser.stop();
    rig.trace.push('voice:tts:cancel');
  };

  // Text arriving before any mode announcement takes the browser path.
  rig.onTextChunk = () => {
    const streamingOwnsSpeech = rig.ttsMode === 'server';
    if (!streamingOwnsSpeech) {
      rig.browser.speak();
      rig.trace.push('ai:tts:response:chunk -> browser.speak');
    }
  };

  rig.voices = () => [...rig.audible];
  return rig;
};

const assertSingleVoice = (rig, when) => {
  const v = rig.voices();
  assert.ok(
    v.length <= 1,
    `${when}: expected at most one audible voice, got [${v.join(', ')}]`,
  );
};

const assertNeverTwoVoices = (rig, when) => {
  // Any single moment with two voices is a user-visible duplicate.
  assertSingleVoice(rig, when);
};

const main = async () => {
  console.log('==========================================================');
  console.log('Voice duplication regression — one response, one voice');
  console.log('==========================================================');

  // -----------------------------------------------------------------------
  // CASE 0 (the reported bug): one response, mode announced twice.
  // Pre-fix the legacy WAV opener was admitted DURING the worklet pre-roll
  // window: it spoke the first sentence, then the worklet's first chunk
  // preempted it and re-spoke the whole response from the start — the
  // user-visible "voice 1 says the greeting, voice 2 restarts everything"
  // double voice. Admission is now locked the moment `voice:tts:start`
  // arrives, so the legacy channel stays silent and the worklet is the only
  // voice.
  // -----------------------------------------------------------------------
  await test('CASE 0: duplicate ai:tts:mode must not produce two voices', () => {
    const rig = makeRig();
    const respId = 'resp_test_1';
    rig.onMode('server', respId);
    rig.onStart();                       // arms the engine; not audible yet
    rig.onWav({ index: 0 });             // legacy opener must be suppressed
    assert.deepStrictEqual(rig.voices(), [],
      'legacy WAV must not open while the worklet stream is armed (reported race)');
    rig.onPcm({ becomesAudible: false }); // chunk accepted behind the pre-roll
    assert.deepStrictEqual(rig.voices(), [],
      'still silent behind the pre-roll; nothing else may speak');
    rig.onPcm();                          // pre-roll elapsed -> PCM audible
    assert.deepStrictEqual(rig.voices(), ['streaming-server'],
      'exactly one voice for the whole response, never a restart');

    // The pre-fix server announced `ai:tts:mode` AGAIN for the SAME response.
    // That reset ownership while the worklet kept speaking, so the legacy
    // buffer's flushed tail was admitted and opened a SECOND voice.
    rig.onMode('server', respId);
    assertNeverTwoVoices(rig, 'after duplicate mode');
    assert.ok(rig.trace.includes('ai:tts:mode:dup-ignored'),
      'the repeat announcement must be ignored, not treated as a new response');
    rig.onWav({ index: 1 });             // legacy tail segment from flush()
    assertNeverTwoVoices(rig, 'after legacy tail segment');
    rig.onPcm();
    assertNeverTwoVoices(rig, 'after worklet flush');
    assert.strictEqual(rig.opens.legacy, 0,
      'legacy must never open while the stream owns the response');
  });

  await test('a genuinely new response still hard-resets after a duplicate was ignored', () => {
    const rig = makeRig();
    rig.onMode('server', 'resp_a');
    rig.onStart();
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server']);
    rig.onMode('server', 'resp_a');      // duplicate -> ignored
    rig.onMode('server', 'resp_b');      // new response -> hard reset
    assert.deepStrictEqual(rig.voices(), [], 'a new response clears the old voice');
    assert.strictEqual(rig.ttsResponseId, 'resp_b');
  });

  await test('an id-less mode from an older server keeps the legacy behaviour', () => {
    // Backward compatibility: no responseId means the client cannot tell a
    // repeat from a new response, so it must keep taking the reset path rather
    // than silently ignoring announcements.
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server']);
    rig.onMode('server');
    assert.deepStrictEqual(rig.voices(), [], 'id-less announcement still resets');
  });

  // -----------------------------------------------------------------------
  await test('CASE 1: streaming server TTS active -> browser speechSynthesis count = 0', () => {
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    for (let i = 0; i < 5; i += 1) {
      rig.onTextChunk();
      rig.onWav({ index: i });
      rig.onPcm();
      assertNeverTwoVoices(rig, `chunk ${i}`);
    }
    assert.strictEqual(rig.opens.browser, 0, 'browser speechSynthesis must never speak');
  });

  await test('CASE 2: streaming server TTS active -> legacy WAV opens at most once', () => {
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    for (let i = 0; i < 6; i += 1) {
      rig.onWav({ index: i });
      rig.onPcm();
      assertNeverTwoVoices(rig, `sentence ${i}`);
    }
    assert.ok(rig.opens.legacy <= 1, `legacy opened ${rig.opens.legacy} times`);
  });

  await test('CASE 3: browser fallback only -> exactly one speechSynthesis call', () => {
    const rig = makeRig();
    rig.onMode('browser');
    rig.onTextChunk();
    assert.deepStrictEqual(rig.voices(), ['browser-speechSynthesis']);
    assert.strictEqual(rig.opens.browser, 1);
    assert.strictEqual(rig.opens.worklet, 0, 'no server stream in browser mode');
    assert.strictEqual(rig.opens.legacy, 0, 'no legacy WAV in browser mode');
  });

  await test('CASE 4: provider failure -> original source flushed before fallback', () => {
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    rig.onWav({ index: 0 });
    // Provider failure: the server cancels the stream, then the response
    // continues and the client may fall back. Never simultaneous.
    rig.onCancel();
    assert.deepStrictEqual(rig.voices(), [], 'cancel must silence every source');
    rig.onMode('browser');
    rig.onTextChunk();
    assertSingleVoice(rig, 'after fallback');
    assert.strictEqual(rig.opens.worklet, 1);
  });

  await test('CASE 5: repeated mount/unmount -> one event produces one playback', () => {
    // Each mount builds a fresh rig (fresh ownership machine) but the ENGINES
    // are page-global. Simulate a remount by re-running the same response.
    const engineOpens = [];
    for (let mount = 0; mount < 3; mount += 1) {
      const rig = makeRig();
      rig.onMode('server');
      rig.onStart();
      rig.onWav({ index: 0 });
      rig.onPcm();
      rig.onEnd();
      engineOpens.push(rig.opens.worklet);
      assertNeverTwoVoices(rig, `mount ${mount}`);
    }
    assert.deepStrictEqual(engineOpens, [1, 1, 1], 'one playback per response per mount');
  });

  await test('CASE 6: multiple sentence chunks all belong to one TTS session', () => {
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    const sentences = 8;
    for (let i = 0; i < sentences; i += 1) {
      rig.onWav({ index: i });
      rig.onPcm();
      assertNeverTwoVoices(rig, `sentence ${i}`);
    }
    rig.onEnd();
    assert.strictEqual(rig.opens.worklet, 1, 'exactly one stream for the response');
    assert.ok(rig.opens.legacy <= 1, `legacy opened ${rig.opens.legacy} times`);
  });

  await test('CASE 7: barge-in/cancel -> the old source cannot resume speaking', () => {
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server']);
    rig.onCancel();
    assert.deepStrictEqual(rig.voices(), [], 'cancel silences everything');
    // Late in-flight audio from the cancelled stream must not resurrect a voice.
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), [], 'late chunk after cancel stays silent');
    // And the NEXT response starts clean with exactly one voice.
    rig.onMode('server');
    rig.onStart();
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server']);
  });

  // -----------------------------------------------------------------------
  // The within-response stream change that the pre-fix code mishandled.
  // -----------------------------------------------------------------------
  await test('a second stream inside one response preserves ownership', () => {
    // The legacy channel is locked out for the WHOLE response once the first
    // stream is armed, so a superseding `voice:tts:start` (and any late WAV
    // segments) can never re-open a second voice.
    const rig = makeRig();
    rig.onMode('server');
    rig.onStart();
    rig.onWav({ index: 0 });            // suppressed: stream armed
    rig.onStart();                      // superseding stream, SAME response
    rig.onWav({ index: 1 });            // still suppressed (continuation)
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server'],
      'exactly one voice across the stream change');
    assert.strictEqual(
      rig.opens.legacy, 0,
      'legacy must never open while the stream owns the response',
    );
  });

  await test('legacy WAV before any stream still opens, then is preempted by the stream', () => {
    // True fallback ordering: the WAV path opened while no stream was
    // announced (e.g. server voice streamed late). When the stream finally
    // announces, the FIRST worklet chunk must stop the open WAV — never
    // join it.
    const rig = makeRig();
    rig.onMode('server');
    rig.onWav({ index: 0 });            // no stream yet → legacy admits
    assert.deepStrictEqual(rig.voices(), ['legacy-server']);
    rig.onStart();                      // stream announces (WAV still open)
    rig.onPcm();
    assert.deepStrictEqual(rig.voices(), ['streaming-server'],
      'worklet must preempt the open WAV, not play alongside it');
    assert.strictEqual(rig.opens.legacy, 1, 'opened once, then handed off');
  });

  await test('ownership machine API contract', () => {
    const o = createVoiceOwnership();
    assert.deepStrictEqual(o.beginStream(), { continuation: false, first: true });
    assert.strictEqual(o.isStreamLive(), true);
    assert.deepStrictEqual(o.beginStream(), { continuation: true, first: false });
    o.markLegacyLive();
    o.beginStream();                   // continuation must NOT clear legacyLive
    assert.deepStrictEqual(o.onWorkletChunk(), { first: true, preemptLegacy: true });
    o.endStream();
    assert.strictEqual(o.isStreamLive(), false);
    assert.deepStrictEqual(o.beginStream(), { continuation: false, first: true },
      'after endStream a new response starts clean');
  });

  // -----------------------------------------------------------------------
  // Structural lock on the hook wiring (house style: *_Source style checks).
  // -----------------------------------------------------------------------
  // Extract a `socket.on('evt', (data) => { ... })` handler body with real
  // brace matching. Splitting on '});' is wrong: any call taking an object
  // argument, e.g. console.warn('x', { id }), also ends in '});'.
  const handlerBody = (src, event) => {
    const marker = `socket.on('${event}'`;
    const at = src.indexOf(marker);
    if (at === -1) return null;
    const open = src.indexOf('{', src.indexOf('=>', at));
    if (open === -1) return null;
    let depth = 0;
    for (let i = open; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') {
        depth -= 1;
        if (depth === 0) return src.slice(open, i + 1);
      }
    }
    return null;
  };

  const useSocketSrc = fs.readFileSync(
    path.join(here, '..', 'src', 'hooks', 'useSocket.js'),
    'utf8',
  );

  await test('useSocket voice:tts:start uses the stream-aware API, not reset()', () => {
    const handler = handlerBody(useSocketSrc, 'voice:tts:start');
    assert.ok(handler, 'could not locate the voice:tts:start handler');
    assert.ok(
      /voiceOwnershipRef\.current\.beginStream\(\)/.test(handler),
      'voice:tts:start must call beginStream()',
    );
    assert.ok(
      !/voiceOwnershipRef\.current\.reset\(\)/.test(handler),
      'voice:tts:start must not reset ownership (that re-opened the legacy voice)',
    );
  });

  await test('useSocket ai:tts:mode stops every other source at the new-response boundary', () => {
    const handler = handlerBody(useSocketSrc, 'ai:tts:mode');
    assert.ok(handler, 'could not locate the ai:tts:mode handler');
    assert.ok(/resetAudio\(\)/.test(handler), 'must clear the legacy WAV queue');
    assert.ok(/cancelStream/.test(handler), 'must stop the worklet still speaking');
    assert.ok(/stopSpeech/.test(handler), 'must stop browser speechSynthesis');
  });

  await test('useSocket ai:tts:mode ignores a repeat for the response already playing', () => {
    const handler = handlerBody(useSocketSrc, 'ai:tts:mode');
    assert.ok(handler, 'could not locate the ai:tts:mode handler');
    assert.ok(
      /responseId\s*===\s*ttsResponseIdRef\.current/.test(handler),
      'must compare responseId against the armed response to detect a duplicate',
    );
    // The duplicate guard must return BEFORE the destructive reset, otherwise
    // the ignored duplicate would still tear down the live voice.
    const guardAt = handler.indexOf('ttsResponseIdRef.current');
    const resetAt = handler.indexOf('voiceOwnershipRef.current.reset()');
    assert.ok(guardAt !== -1 && resetAt !== -1, 'expected both a guard and a reset');
    assert.ok(guardAt < resetAt, 'the duplicate guard must precede the reset');
  });

  await test('useSocket voice:tts:end closes the stream in the ownership machine', () => {
    assert.ok(
      /voiceOwnershipRef\.current\.endStream\(\)/.test(useSocketSrc),
      'voice:tts:end must call endStream() so the next response starts clean',
    );
  });

  await test('NEGATIVE CONTROL: the pre-fix mode handler does produce two voices', () => {
    // Guards the suite itself. This is the PRE-FIX `ai:tts:mode` handler:
    // an unconditional reset, with no notion of which response it belongs to.
    // It must BREAK the "one response, one voice" invariant -- if this ever
    // passes, the assertions above have stopped discriminating and the suite
    // is worthless.
    const rig = makeRig();
    // The ORIGINAL handler: reset the legacy queue and the ownership machine.
    // Note what it did NOT do -- it never stopped the worklet, never stopped
    // browser speech, and had no way to recognise a repeat announcement.
    const preFixOnMode = (mode) => {
      rig.legacy.reset();
      rig.ownership.reset();       // workletSeen := false, with no identity
      rig.ttsMode = mode === 'server' ? 'server' : 'browser';
    };

    preFixOnMode('server');
    rig.onStart();
    rig.onWav({ index: 0 });
    rig.onPcm();                    // PCM audible, preempts the WAV
    assert.deepStrictEqual(rig.voices(), ['streaming-server']);

    preFixOnMode('server');         // the same response announces mode again
    rig.onWav({ index: 1 });        // legacy flush tail -> SECOND voice
    const voices = rig.voices();
    assert.ok(
      voices.length > 1,
      `pre-fix code should reproduce the bug, but saw [${voices.join(', ')}]`,
    );
    assert.ok(
      voices.includes('streaming-server') && voices.includes('legacy-server'),
      `expected a streaming PCM + legacy WAV overlap, saw [${voices.join(', ')}]`,
    );
  });

  await test('NEGATIVE CONTROL: the pre-fix start handler forgets the open legacy voice', () => {
    // Pre-fix, `voice:tts:start` called reset() unconditionally, clearing the
    // legacyLive bit that onWorkletChunk() needs to preempt an open WAV.
    const preFix = createVoiceOwnership();
    preFix.beginStream();
    preFix.markLegacyLive();
    preFix.reset();                 // pre-fix: unconditional
    preFix.beginStream();           // superseding stream, same response
    assert.deepStrictEqual(
      preFix.onWorkletChunk(),
      { first: true, preemptLegacy: false },
      'pre-fix ownership forgets the open WAV, so it is not preempted',
    );

    const fixed = createVoiceOwnership();
    fixed.beginStream();
    fixed.markLegacyLive();
    fixed.beginStream();            // stream-aware: treated as a continuation
    assert.deepStrictEqual(
      fixed.onWorkletChunk(),
      { first: true, preemptLegacy: true },
      'stream-aware ownership must still preempt the open WAV',
    );
  });

  console.log('==========================================================');
  console.log(`Result: ${passed.length} pass, ${failed.length} fail`);
  if (failed.length) process.exitCode = 1;
};

await main();
