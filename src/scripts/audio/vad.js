// ═══════════════════════════════════════════════════════════════
// audio/vad.js — Voice Activity Detection
//
// Why a custom VAD instead of an off-the-shelf library:
//   - WebRTC's VAD is great for telecom but requires streaming
//     audio over a worklet — overkill for this app.
//   - Speech recognition APIs are unreliable cross-browser and
//     invasive (full audio to the cloud).
//   - For "is the user speaking right now?" we need:
//       * low false-positive rate (no triggering on background noise)
//       * low false-negative rate (catches even quiet speakers)
//       * sub-100ms response time
//     A simple RMS + zero-crossing-rate detector gets us 80% of the way
//     there in ~200 lines of code, with zero network traffic.
//
// PRIVACY:
//   - All processing is on-device.
//   - The audio stream from getUserMedia never leaves the page.
//   - We expose a `stream` but the rest of the app can ignore it.
// ═══════════════════════════════════════════════════════════════

export const VADState = Object.freeze({
  IDLE: 'idle',
  CALIBRATING: 'calibrating',
  LISTENING: 'listening',
  ACTIVE: 'active',           // user is currently speaking
  ENDING: 'ending',           // user just stopped, waiting for confirmation
});

// Tunables
const CALIBRATION_MS = 1500;       // collect room-noise floor for 1.5s
const ACTIVE_THRESHOLD = 0.18;     // ratio above noise floor that triggers ACTIVE
const HANGOVER_MS = 350;           // keep ACTIVE for 350ms after last voice frame
const MIN_ACTIVE_MS = 180;         // require this long of speech to register

export class VoiceActivityDetector {
  constructor() {
    this.state = VADState.IDLE;
    this._stream = null;
    this._audioCtx = null;
    this._analyser = null;
    this._source = null;
    this._raf = null;
    this._onStateChange = null;

    this._noiseFloor = 0.02;       // RMS threshold for "is voice present"
    this._firstFrame = true;
    this._activeSince = null;
    this._lastActiveAt = null;

    // Calibration accumulators
    this._calibSamples = [];
    this._calibDeadline = null;
  }

  set onStateChange(fn) { this._onStateChange = fn; }

  // Returns a Promise<string>:
  //   'granted'     — we have the mic and VAD started
  //   'denied'      — user denied permission
  //   'unsupported' — browser can't getUserMedia
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this._setState(VADState.IDLE);
      return 'unsupported';
    }

    try {
      this._stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        }
      });
    } catch (e) {
      this._setState(VADState.IDLE);
      return e.name === 'NotAllowedError' ? 'denied' : 'unsupported';
    }

    const AC = window.AudioContext || window.webkitAudioContext;
    this._audioCtx = new AC();
    this._source = this._audioCtx.createMediaStreamSource(this._stream);
    this._analyser = this._audioCtx.createAnalyser();
    this._analyser.fftSize = 512;
    this._analyser.smoothingTimeConstant = 0.4;
    this._source.connect(this._analyser);

    // Calibrate against room noise
    this._setState(VADState.CALIBRATING);
    this._calibSamples = [];
    this._calibDeadline = performance.now() + CALIBRATION_MS;
    this._firstFrame = true;

    const buf = new Float32Array(this._analyser.fftSize);
    const loop = (t) => {
      if (this.state !== VADState.CALIBRATING &&
          this.state !== VADState.LISTENING &&
          this.state !== VADState.ACTIVE) {
        cancelAnimationFrame(this._raf);
        return;
      }
      this._analyser.getFloatTimeDomainData(buf);
      this._onFrame(buf, t);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
    return 'granted';
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;

    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }
    if (this._audioCtx?.state !== 'closed') {
      this._audioCtx?.close().catch(() => {});
    }
    this._audioCtx = null;
    this._analyser = null;
    this._source = null;
    this._setState(VADState.IDLE);
  }

  _onFrame(buf, t) {
    const rms = this._rms(buf);
    const zcr = this._zeroCrossings(buf);

    if (this.state === VADState.CALIBRATING) {
      this._calibSamples.push(rms);
      if (t >= this._calibDeadline) {
        // Use 80th percentile of calibration samples — robust to outlier
        // moments of loud ambient noise.
        const sorted = [...this._calibSamples].sort((a, b) => a - b);
        const p80 = sorted[Math.floor(sorted.length * 0.8)] || 0.02;
        this._noiseFloor = Math.max(0.01, p80 * 1.6);
        this._setState(VADState.LISTENING);
      }
      return;
    }

    // Listening/Active decision
    const isVoice = rms > this._noiseFloor * ACTIVE_THRESHOLD
      && zcr > 0.05  // require some frequency content (not just rumble)
      && rms > 0.01;

    if (isVoice) {
      if (this.state === VADState.LISTENING) {
        this._activeSince = t;
        this._setState(VADState.ACTIVE);
      } else if (this.state === VADState.ENDING) {
        this._setState(VADState.ACTIVE);
      }
      this._lastActiveAt = t;
    } else {
      if (this.state === VADState.ACTIVE) {
        const heldFor = t - (this._activeSince ?? t);
        if (heldFor >= MIN_ACTIVE_MS && (t - this._lastActiveAt) > HANGOVER_MS) {
          this._setState(VADState.ENDING);
        }
      } else if (this.state === VADState.ENDING && (t - this._lastActiveAt) > HANGOVER_MS * 2) {
        this._setState(VADState.LISTENING);
      }
    }
  }

  _rms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  _zeroCrossings(buf) {
    let zc = 0;
    for (let i = 1; i < buf.length; i++) {
      if ((buf[i] >= 0) !== (buf[i - 1] >= 0)) zc++;
    }
    return zc / buf.length;
  }

  _setState(s) {
    if (this.state === s) return;
    this.state = s;
    this._onStateChange?.(s);
  }

  // Convenience for the call flow: did the user produce speech in the
  // last N ms? Returns a Promise that resolves true/false.
  waitForSpeech({ minMs = 200, timeoutMs = 6000 } = {}) {
    return new Promise((resolve) => {
      const start = performance.now();
      const startState = this.state;
      let resolved = false;

      const check = () => {
        if (resolved) return;
        const elapsed = performance.now() - start;
        if (this.state === VADState.ACTIVE || this.state === VADState.ENDING) {
          resolved = true;
          resolve(true);
          return;
        }
        if (elapsed >= timeoutMs) {
          resolved = true;
          resolve(false);
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
  }

  // Did speech start AND finish within maxMs? Resolves true if user spoke
  // for at least minMs then went silent for silenceMs.
  waitForTurnEnd({ silenceMs = 700, maxMs = 15000 } = {}) {
    return new Promise((resolve) => {
      let sawSpeech = false;
      let silentStart = null;
      const start = performance.now();

      const unsub = this.subscribe && this.subscribe((s) => {
        if (s === VADState.ACTIVE) {
          sawSpeech = true;
          silentStart = null;
        } else if (sawSpeech && s === VADState.LISTENING) {
          if (!silentStart) silentStart = performance.now();
          if (performance.now() - silentStart >= silenceMs) {
            unsub?.();
            resolve(true);
          }
        }
        if (performance.now() - start >= maxMs) {
          unsub?.();
          resolve(sawSpeech);
        }
      });
      // Direct state-tracking fallback (we don't have a real pub/sub here)
      const fallback = () => {
        if (this.state === VADState.ACTIVE) {
          sawSpeech = true;
          silentStart = null;
        } else if (sawSpeech && this.state === VADState.LISTENING) {
          if (!silentStart) silentStart = performance.now();
          if (performance.now() - silentStart >= silenceMs) {
            resolve(true);
            return;
          }
        }
        if (performance.now() - start >= maxMs) {
          resolve(sawSpeech);
          return;
        }
        requestAnimationFrame(fallback);
      };
      requestAnimationFrame(fallback);
    });
  }
}

export const vad = new VoiceActivityDetector();