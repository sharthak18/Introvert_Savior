// ═══════════════════════════════════════════════════════════════
// audio/spotted.js — Cue-phrase spotter (v1: silence pattern + signal)
//
// What this does:
//   Detects when the user has produced *something* that resembles an
//   utterance (a soft cue, a "yeah", a sigh, etc.) — without doing
//   speech-to-text. Phase v1 uses silence detection only (VAD state
//   transitions). Phase v1.1 (post-launch) will add an offline keyword
//   spotter for English soft-cue phrases.
//
// Why no cloud STT:
//   Cloud STT uploads the user's microphone audio to a third party
//   every time they open the app. For a privacy-first tool for
//   introverts — many of whom may be trauma-survivors or anxious
//   about surveillance — this is unacceptable.
//
// Trade-off:
//   Without STT we can't branch on what the user *says*.
//   We branch on the *fact* that they spoke (and how long).
//   The scripts include backchannel prompts ("yeah", "right?") that
//   work either with or without specific content.
// ═══════════════════════════════════════════════════════════════

import { vad, VADState } from './vad.js';

// Soft cue phrases that the topic scripts explicitly invite.
// Phrases the user might naturally say back to a friendly caller.
const SOFT_CUES = [
  'yeah', 'right', 'mm-hmm', 'mhm', 'definitely', 'totally',
  'exactly', 'true', 'okay', 'ok', 'cool', 'nice', 'oh',
  'really', 'no way', 'haha', 'hahaha',
];

export class CueSpotter {
  constructor() {
    this.subscribers = new Set();
    vad.onStateChange = (s) => this._onVAD(s);
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  _onVAD(state) {
    // ACTIVE → ENDING transition = "user just produced speech".
    // We don't know what they said; we only know they spoke for >MIN_ACTIVE_MS.
    for (const fn of this.subscribers) {
      try {
        if (state === VADState.ENDING) fn({ type: 'speech-segment' });
        if (state === VADState.ACTIVE) fn({ type: 'speech-start' });
        if (state === VADState.CALIBRATING) fn({ type: 'calibrating' });
        if (state === VADState.LISTENING) fn({ type: 'idle' });
      } catch (e) {}
    }
  }
}

export const cueSpotter = new CueSpotter();
export { SOFT_CUES };