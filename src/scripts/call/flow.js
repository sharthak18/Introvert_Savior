// ═══════════════════════════════════════════════════════════════
// call/flow.js — The dialogue state machine
//
// This is the heart of the product. It coordinates:
//   - Scripted lines from the topic
//   - Audio playback (engine.js)
//   - Listening for the user (vad.js + spotted.js)
//   - Interrupt handling (tap + barge-in)
//   - UI updates (wave, transcript)
//
// Design goals:
//   1. Feel like a real conversation, not a pre-recorded audio book.
//   2. User can interrupt at any moment, by voice OR by tap.
//   3. Graceful degradation:
//        - No mic permission   → tap-to-interrupt + fixed timer
//        - No audio playback   → text-mode with progress bar
//   4. The "listen" phase ends the moment the user stops speaking,
//      not after a fixed timer.
// ═══════════════════════════════════════════════════════════════

import { store } from '../state.js';
import { showScreen } from '../router.js';
import { audio } from '../audio/engine.js';
import { vad, VADState } from '../audio/vad.js';
import { cueSpotter } from '../audio/spotted.js';
import { LANG_DATA, getLang } from '../i18n.js';
import { TOPICS } from '../../data/topics.js';

const TIMERS = Object.freeze({
  RINGING_MS: 1600,
  LISTEN_MIN_MS: 1500,        // never interrupt the user faster than this
  LISTEN_MAX_MS: 12000,       // never wait forever — assume silence
  HOOKS_SILENCE_MS: 600,      // how long user must be silent before we resume
  WAVE_ANIM_MS: 380,          // match wave CSS animation duration
});

export const CallPhase = Object.freeze({
  IDLE: 'idle',
  RINGING: 'ringing',
  CONNECTING: 'connecting',
  SPEAKING: 'speaking',
  LISTENING: 'listening',
  HOOKS_SILENCE: 'hooks_silence',
  ENDING: 'ending',
  ENDED: 'ended',
});

let _script = [];                  // current script (array of {text, listen})
let _index = 0;
let _hooksTimer = null;
let _maxTimer = null;
let _unsubSpotter = null;

export async function startCall(topic, isCustom = false) {
  // Pre-warm audio on user gesture (first touch).
  audio.prewarm();

  store.set({
    topic,
    isCustom,
    callPhase: CallPhase.RINGING,
    isCallActive: false,
    speechIndex: 0,
    speechQueue: [],
    callStartTime: null,
    isMuted: false,
  });

  // Wire call screen
  paintCallScreen(topic);

  showScreen('call');

  // Optional haptic
  if (navigator.vibrate) navigator.vibrate?.([200, 100, 200]);

  // Begin mic (will gracefully fall back to tap-mode if denied).
  beginListening();

  // Wait through the ringing ringtone period.
  await sleep(TIMERS.RINGING_MS);

  // Connect.
  store.set({ callPhase: CallPhase.CONNECTING, isCallActive: true, callStartTime: Date.now() });
  document.getElementById('call-status-text').textContent =
    getLang(store.get('lang')).ui.activeCall ?? 'Active Call';
  paintIdle();
  startTimer();

  // Build the script (built-in or comfort-script fallback).
  if (isCustom) {
    _script = [...(LANG_DATA[store.get('lang')]?.comfortScript || LANG_DATA.en.comfortScript)];
  } else if (store.get('lang') === 'en' && topic.script) {
    _script = [...topic.script];
  } else {
    _script = [...(LANG_DATA[store.get('lang')]?.comfortScript || LANG_DATA.en.comfortScript)];
  }

  store.set({ speechQueue: _script });
  beginCallLoop();
}

export function beginCallLoop() {
  _index = 0;
  speakNext();
}

function speakNext() {
  if (!store.get('isCallActive')) return;
  const phase = store.get('callPhase');

  // Don't restart if we're in a transitional phase.
  if (phase === CallPhase.LISTENING || phase === CallPhase.HOOKS_SILENCE) {
    // These end themselves.
    return;
  }

  // Loop the queue gently (with a meaningful pause).
  if (_index >= _script.length) {
    _index = 0;
    store.set({ speechIndex: 0 });
    setTimeout(() => speakNext(), 1500);
    return;
  }

  store.set({ speechIndex: _index, callPhase: CallPhase.SPEAKING });
  paintSpeaking();

  const line = _script[_index];
  updateTranscript(line.text, /* showListen */ false);

  // Play (fire-and-await). Interrupt handled by caller via stop().
  audio.play({
    text: line.text,
    lang: store.get('lang'),
    lineKey: `${store.get('topic')?.id || 'custom'}:${store.get('lang')}:${_index}`,
  }).then(({ reason }) => {
    if (!store.get('isCallActive')) return;

    if (reason === 'completed') {
      enterListeningPhase();
    } else if (reason === 'interrupted') {
      // Don't advance — the user wanted us to stop. Ask if they want to continue.
      enterHookSilence();
    } else if (reason === 'unavailable') {
      // Audio couldn't play. Fall back to text-mode read timer.
      enterListeningPhase();
    }
  });
}

// After our line finishes, we listen to the user.
// Both timer-based fallback AND VAD-active mode are active in parallel:
// whichever happens first decides when we continue.
function enterListeningPhase() {
  store.set({ callPhase: CallPhase.LISTENING });
  paintListening();
  updateTranscript(/* listen prompt */);
  showListenPrompt();

  let resolved = false;
  const finish = (reason) => {
    if (resolved) return;
    resolved = true;
    if (_hooksTimer) { clearTimeout(_hooksTimer); _hooksTimer = null; }
    if (_maxTimer)   { clearTimeout(_maxTimer);   _maxTimer   = null; }
    if (_unsubSpotter) { _unsubSpotter(); _unsubSpotter = null; }
    hideListenPrompt();

    _index++;
    store.set({ speechIndex: _index });
    setTimeout(() => speakNext(), 280);
  };

  // Hard cap: even if user is silent, we resume after MAX_MS.
  _maxTimer = setTimeout(() => {
    if (!store.get('isCallActive')) return;
    finish('max');
  }, TIMERS.LISTEN_MAX_MS);

  // Prefer VAD-driven finish when available.
  if (store.get('micPermission') === 'granted' && vad.state !== VADState.IDLE) {
    _unsubSpotter = cueSpotter.subscribe((ev) => {
      // The 'speech-segment' cue fires when the user said something
      // AND went silent for ≥HOOKS_SILENCE_MS afterwards.
      if (ev.type === 'speech-segment') finish('speech');
    });

    // Fallback: even if they speak for a really long time, we wait for
    // a silence gap to be sure they finished.
    _hooksTimer = setTimeout(() => {
      if (vad.state === VADState.LISTENING) finish('silence');
    }, TIMERS.LISTEN_MIN_MS + TIMERS.HOOKS_SILENCE_MS);
  } else {
    // No mic — listen for tap-to-skip OR timed listen prompt.
    // The user can tap the mic button to advance immediately.
    _hooksTimer = setTimeout(() => finish('timer'), TIMERS.LISTEN_MIN_MS);
  }
}

// User interrupted us. Wait to see if they speak, then resume.
function enterHookSilence() {
  store.set({ callPhase: CallPhase.HOOKS_SILENCE });
  paintListening();

  let resolved = false;
  const finish = () => {
    if (resolved) return;
    resolved = true;
    if (_hooksTimer) { clearTimeout(_hooksTimer); _hooksTimer = null; }
    if (_maxTimer)   { clearTimeout(_maxTimer);   _maxTimer   = null; }
    _index++;
    store.set({ speechIndex: _index });
    setTimeout(() => speakNext(), 200);
  };

  // Wait briefly to see if the user wants to speak first; otherwise resume.
  _hooksTimer = setTimeout(finish, TIMERS.LISTEN_MIN_MS);

  // If they ARE speaking, wait for them to finish.
  if (store.get('micPermission') === 'granted' && vad.state !== VADState.IDLE) {
    _unsubSpotter = cueSpotter.subscribe((ev) => {
      if (ev.type === 'speech-segment' || ev.type === 'speech-start') {
        // They started talking again — clear timeout and wait for end.
        clearTimeout(_hooksTimer);
        _hooksTimer = null;
      }
      if (ev.type === 'speech-segment') finish();
    });
  }
}

// Tap-to-interrupt (always works, regardless of mic permission).
export function userInterrupt() {
  if (!store.get('isCallActive')) return;
  if (store.get('callPhase') !== CallPhase.SPEAKING) {
    // Tap while already listening? Treat as "I'm done, continue".
    audio.stop();
    enterHookSilence();
    return;
  }
  audio.stop();
  enterHookSilence();
}

export function endCall() {
  if (!store.get('isCallActive') && store.get('callPhase') === CallPhase.IDLE) return;

  store.set({ callPhase: CallPhase.ENDING });
  audio.stop();
  if (_hooksTimer) clearTimeout(_hooksTimer);
  if (_maxTimer) clearTimeout(_maxTimer);
  if (_unsubSpotter) { _unsubSpotter(); _unsubSpotter = null; }

  const duration = getCallDuration();
  store.resetCall();
  stopTimer();

  // Haptic
  if (navigator.vibrate) navigator.vibrate?.([100, 50, 100]);

  // Update post-call UI
  paintPostCall(duration);

  showScreen('postcall');
}

export function toggleMute() {
  const next = !store.get('isMuted');
  store.set({ isMuted: next });
  audio.setMuted(next);
  paintMute();
}

// ── Mic / VAD setup ─────────────────────────────────────────

async function beginListening() {
  if (!navigator.mediaDevices?.getUserMedia) {
    store.set({ micPermission: 'unsupported' });
    return;
  }
  // Don't await — we want the call to start even if the user takes a moment
  // to grant permission. The listening module makes the call flow adaptive.
  const result = await vad.start();
  store.set({ micPermission: result });

  // Update UI
  paintMicIndicator();

  if (result === 'granted') {
    store.set({ vadActive: true });
  }
}

// ── UI helpers ──────────────────────────────────────────────

function paintCallScreen(topic) {
  const name = topic.persona ?? 'Friend';
  document.getElementById('call-name').textContent = name;
  document.getElementById('avatar-emoji').textContent = topic.icon ?? '👤';
  document.getElementById('call-timer').textContent = '0:00';
  document.getElementById('call-status-text').textContent =
    getLang(store.get('lang')).ui.connecting ?? 'Connecting';

  const screen = document.getElementById('screen-call');
  if (topic.color) {
    screen.style.setProperty('--cb-color', topic.color);
    screen.style.setProperty('--cb-glow', topic.color + '44');
    document.querySelector('.call-bg-blob')?.style.setProperty('--cb-color', topic.color + '44');
  }
  resetWave();
}

function paintIdle()      { setWave('idle'); }
function paintListening() { setWave('listening'); }
function paintSpeaking()  { setWave('speaking'); }

function resetWave()      { setWave('idle'); }
function setWave(state) {
  const w = document.getElementById('sound-wave');
  if (!w) return;
  w.className = 'sound-wave' + (state === 'idle' ? ' idle' : ` ${state}`);
}

function updateTranscript(textOrNull, showListen = true) {
  const box = document.getElementById('transcript-box');
  if (!box) return;
  if (textOrNull == null) {
    box.innerHTML = `<span class="transcript-placeholder">...</span>`;
  } else {
    box.innerHTML = `
      <p class="transcript-line">${escapeHtml(textOrNull)}</p>
      ${showListen ? '<div class="listen-prompt hidden" id="listen-prompt">🎤 Your turn...</div>' : ''}
    `;
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function paintMicIndicator() {
  const status = store.get('micPermission');
  const el = document.getElementById('mic-state');
  if (!el) return;
  if (status === 'granted') {
    el.textContent = '🎙️ Listening';
    el.classList.add('active');
  } else if (status === 'denied') {
    el.textContent = '🔇 Tap to skip';
    el.classList.remove('active');
  } else if (status === 'unsupported') {
    el.textContent = '🔇 Tap to skip';
    el.classList.remove('active');
  } else {
    el.textContent = '🎙️ Starting...';
  }
}

function paintMute() {
  const btn = document.getElementById('btn-mute');
  if (!btn) return;
  btn.classList.toggle('active', store.get('isMuted'));
  btn.setAttribute('aria-pressed', String(store.get('isMuted')));
  const label = document.getElementById('mute-label');
  if (label) label.textContent = store.get('isMuted') ? 'Unmute' : 'Mute';
}

// Listen-prompt countdown
function showListenPrompt() {
  const el = document.getElementById('listen-prompt');
  if (!el) return;
  el.classList.remove('hidden');
  let remain = Math.ceil(TIMERS.LISTEN_MIN_MS / 1000);
  el.textContent = `🎤 Your turn… (${remain}s)`;
  const interval = setInterval(() => {
    remain--;
    if (remain > 0) el.textContent = `🎤 Your turn… (${remain}s)`;
    else clearInterval(interval);
  }, 1000);
}
function hideListenPrompt() {
  const el = document.getElementById('listen-prompt');
  if (el) el.classList.add('hidden');
}

// ── Timer ───────────────────────────────────────────────────

let _timerInterval = null;
function startTimer() {
  if (_timerInterval) return;
  _timerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - store.get('callStartTime')) / 1000);
    const m = Math.floor(elapsed / 60);
    const s = elapsed % 60;
    const el = document.getElementById('call-timer');
    if (el) el.textContent = `${m}:${String(s).padStart(2, '0')}`;
  }, 1000);
}
function stopTimer() {
  clearInterval(_timerInterval);
  _timerInterval = null;
}
function getCallDuration() {
  const start = store.get('callStartTime');
  if (!start) return '0:00';
  const elapsed = Math.floor((Date.now() - start) / 1000);
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function paintPostCall(duration) {
  const ui = getLang(store.get('lang')).ui;
  document.getElementById('postcall-title').textContent = ui.postcallTitle ?? 'That was lovely!';
  document.getElementById('postcall-msg').textContent = ui.postcallMsg ?? "Hope you're feeling more at ease. 💙";
  document.getElementById('stat-duration').textContent = duration;
  document.getElementById('stat-dur-label').textContent = ui.durationLabel ?? 'Duration';
  document.getElementById('stat-top-label').textContent = ui.topicStat ?? 'Topic';
  document.getElementById('btn-call-again').textContent = ui.callAgain ?? 'Call Again';
  document.getElementById('btn-back-home').textContent = ui.backHome ?? 'Back to Topics';

  const topic = store.get('topic');
  const name = store.get('isCustom')
    ? topic?.name
    : (topic?.name?.[store.get('lang')] ?? topic?.name?.en ?? '—');
  document.getElementById('stat-topic-name').textContent = name;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}