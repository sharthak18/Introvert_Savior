// ═══════════════════════════════════════════════════════════════
// audio/engine.js — Playback engine
//
// The core abstraction:
//
//   play(line)  →  resolves when audio finishes (or 'soft-end' on interrupt)
//
// Internally it tries three strategies in order:
//   1. Pre-generated audio chunk (cached on disk / IndexedDB).
//      Future use — when we ship audio assets in Phase 3.
//   2. Web Speech synthesis (free, no network, but robotic).
//   3. Text-only mode (the visual progress bar fallback).
//
// We pick the strategy once and stick to it for a session, so the user
// doesn't get a different voice halfway through a call. The preference is
// stored under audioEnginePref.
//
// INTERRUPT MODEL:
//   - `stop(opts)` stops playback within 80ms by ducking the gain then
//     stopping the source node. The state machine handles the difference
//     between a user interrupt (resumes) and an end-of-line (advance).
// ═══════════════════════════════════════════════════════════════

import { audioEnginePref, getString } from '../storage.js';

export const AudioState = Object.freeze({
  IDLE: 'idle',
  LOADING: 'loading',
  PLAYING: 'playing',
  STOPPING: 'stopping',
});

class AudioEngine {
  constructor() {
    this.state = AudioState.IDLE;
    this._activeAudio = null;
    this._activeNode = null;
    this._activeContext = null;
    this._gainNode = null;
    this._strategy = null;       // resolved on first play
    this._strategyResolved = false;
    this._onEnd = null;          // callback registered per play()
    this._onInterrupt = null;
  }

  // Should be called early (e.g. on first user gesture) to pre-warm
  // audio on mobile. iOS in particular requires user-interaction before
  // an AudioContext can produce sound.
  prewarm() {
    try {
      if (!this._activeContext) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this._activeContext = new AC();
      }
      if (this._activeContext?.state === 'suspended') {
        this._activeContext.resume();
      }
    } catch (e) { /* fail silent */ }
  }

  // Returns a promise that resolves when the line finishes (or is interrupted).
  //
  //   opts: {
  //     text:   string,
  //     lang:   'en' | 'hi' | ...,
  //     lineKey: 'music' | '0' | ...   // optional cache key
  //   }
  //
  // The promise resolves to one of:
  //   { reason: 'completed' }      ← played to end
  //   { reason: 'interrupted' }    ← user stopped us
  //   { reason: 'unavailable' }    ← no audio could play; caller should fall back
  play(opts) {
    return new Promise((resolve) => {
      this._onEnd = (reason) => resolve({ reason });

      if (!this._strategyResolved) {
        this._strategy = audioEnginePref.load();
        if (this._strategy === 'auto') {
          this._strategy = this._pickAutoStrategy();
        }
        this._strategyResolved = true;
      }

      // Browsers (especially Safari) suspend AudioContext until user gesture.
      this.prewarm();

      switch (this._strategy) {
        case 'cached':    this._playCached(opts); break;
        case 'tts':       this._playTTS(opts);    break;
        default:          this._playSilent(opts); resolve({ reason: 'unavailable' });
      }
    });
  }

  _pickAutoStrategy() {
    // Prefer cached audio if any pre-generated chunks exist for this language.
    // For Phase 1/2 (no cached audio yet), fall through to silent text-mode.
    // Future phases will have cached audio available.
    if (this._hasCachedFor('en')) return 'cached';
    return 'silent';
  }

  _hasCachedFor(lang) {
    // Hook for Phase 3 (audio assets). Will check an IndexedDB index.
    return false;
  }

  // Stop the current playback within ~80ms. The 80ms target is intentional:
  //   fast enough to feel instant (barge-in is invisible)
  //   slow enough to avoid audible clicks from abrupt sample cutoffs.
  stop() {
    if (this._onEnd) {
      const cb = this._onEnd;
      this._onEnd = null;
      cb({ reason: 'interrupted' });
    }

    this.state = AudioState.STOPPING;

    if (this._activeAudio) {
      try {
        // Fade out then pause.
        const a = this._activeAudio;
        const startVol = a.volume;
        const fadeSteps = 4;
        const fadeMs = 60;
        let i = 0;
        const fade = setInterval(() => {
          i++;
          a.volume = Math.max(0, startVol * (1 - i / fadeSteps));
          if (i >= fadeSteps) {
            clearInterval(fade);
            a.pause();
            a.src = '';
            a.volume = startVol;
          }
        }, fadeMs / fadeSteps);
      } catch (e) {
        this._activeAudio.pause();
        this._activeAudio.src = '';
      }
    }

    if (this._gainNode) {
      try {
        const now = this._activeContext?.currentTime ?? 0;
        this._gainNode.gain.cancelScheduledValues(now);
        this._gainNode.gain.setValueAtTime(this._gainNode.gain.value, now);
        this._gainNode.gain.linearRampToValueAtTime(0, now + 0.08);
        setTimeout(() => {
          try { this._activeNode?.stop(); } catch (e) {}
        }, 100);
      } catch (e) {}
    }

    this.state = AudioState.IDLE;
  }

  setMuted(muted) {
    if (this._activeAudio) this._activeAudio.muted = muted;
  }

  // -------------------------------------------------------------------
  // STRATEGIES
  // -------------------------------------------------------------------

  // Strategy: cached
  // Plays a pre-generated audio chunk from the cache (IndexedDB / Cache API).
  _playCached(opts) {
    this.state = AudioState.LOADING;
    // Phase 3 implementation. For now, behave like silent.
    this._playSilent(opts);
  }

  // Strategy: Web Speech
  // Uses SpeechSynthesisUtterance. Soft voices where available.
  // Tracks an external onend, and routes to onEnd() (interrupt-aware).
  _playTTS(opts) {
    if (!('speechSynthesis' in window)) {
      this._onEnd?.({ reason: 'unavailable' });
      return;
    }

    const u = new SpeechSynthesisUtterance(opts.text);
    const lang = (opts.lang && this._ssmlLang(opts.lang)) || 'en-US';
    u.lang = lang;
    u.rate = 0.95;
    u.pitch = 0.95;
    u.volume = 1.0;

    // Prefer soft voices
    const voices = window.speechSynthesis.getVoices();
    const soft = this._pickSoftVoice(voices, lang);
    if (soft) u.voice = soft;

    this.state = AudioState.PLAYING;
    u.onend = () => {
      if (this.state === AudioState.PLAYING) {
        this.state = AudioState.IDLE;
        this._onEnd?.({ reason: 'completed' });
      }
    };
    u.onerror = () => {
      this.state = AudioState.IDLE;
      this._onEnd?.({ reason: 'unavailable' });
    };

    // Cancel anything pending so barge-in doesn't queue.
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }

  _ssmlLang(code) {
    // We only ship a small subset of TTS codes from the legacy data:
    return ({
      en: 'en-US', hi: 'hi-IN', es: 'es-ES', fr: 'fr-FR',
      de: 'de-DE', pt: 'pt-BR', ar: 'ar-SA', ja: 'ja-JP',
      zh: 'zh-CN', bn: 'bn-IN',
    })[code] || 'en-US';
  }

  _pickSoftVoice(voices, lang) {
    const prefix = lang.split('-')[0].toLowerCase();
    return (
      voices.find(v =>
        v.lang.toLowerCase().startsWith(prefix) &&
        /female|samantha|aria|jenny|neural|natural|google.*\bus\b/i.test(v.name)
      ) ||
      voices.find(v => v.lang.toLowerCase() === lang.toLowerCase()) ||
      voices.find(v => v.lang.toLowerCase().startsWith(prefix)) ||
      voices[0]
    );
  }

  // Strategy: silent text-mode
  // Caller should use the progress bar UI to indicate "reading time".
  _playSilent(opts) {
    // Estimate read time so caller can show progress.
    const readMs = Math.max(1500, (opts.text.length / 3.5) * 1000);
    this.state = AudioState.PLAYING;
    setTimeout(() => {
      if (this.state === AudioState.PLAYING) {
        this.state = AudioState.IDLE;
        this._onEnd?.({ reason: 'completed' });
      }
    }, readMs);
  }

  // Read-only estimate for the silent mode UI. Synchronous.
  estimateReadMs(text) {
    return Math.max(1500, (text.length / 3.5) * 1000);
  }
}

export const audio = new AudioEngine();