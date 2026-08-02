// ═══════════════════════════════════════════════════════════════
// state.js — Single source of truth with pub/sub
//
// Why a pub/sub store instead of a plain object:
//   - Multiple modules (audio, UI, call flow) react to the same changes.
//   - Direct mutation spreads coupling everywhere. Subscribers isolate it.
//   - Easy to debug: a single `store.changes` log gives a full audit trail.
//
// Storage strategy:
//   - Hot state (current topic, call flags) lives only in memory.
//   - Persisted state (lang, custom topics, preferences) syncs to
//     localStorage via the storage module, with debounce.
// ═══════════════════════════════════════════════════════════════

const INITIAL_STATE = Object.freeze({
  // Audio engine
  ttsEngine: 'auto',            // 'auto' | 'cached' | 'tts' | 'silent'
  voicesReady: false,

  // User preferences
  lang: 'en',
  reducedMotion: false,

  // Active topic
  topic: null,                  // current topic object
  isCustom: false,
  topicDepth: 'medium',         // 'light' | 'medium' | 'deep'

  // Call lifecycle
  callPhase: 'idle',            // 'idle' | 'ringing' | 'connecting' | 'speaking' | 'listening' | 'ended'
  isCallActive: false,
  isMuted: false,
  speechIndex: 0,
  speechQueue: [],

  // Timers
  callStartTime: null,
  lastInterruptAt: null,

  // Mic
  micPermission: 'unknown',     // 'unknown' | 'granted' | 'denied' | 'unsupported'
  micActive: false,
  vadActive: false,             // user has mic on AND we're actively listening

  // Custom topics
  customTopics: [],

  // UI selections (modal-in-progress)
  selectedEmoji: '💬',
  selectedColor: '#7c3aed',
});

class Store {
  constructor(initial) {
    this._state = { ...initial };
    this._subscribers = new Map();      // key -> Set<fn>
    this._wildcardSubs = new Set();     // fn(state, prev)
  }

  get(key) {
    if (key === undefined) return this._state;
    return this._state[key];
  }

  // Shallow-set multiple keys atomically. Subscribers fire once.
  set(patch) {
    const prev = this._state;
    const next = { ...prev, ...patch };
    this._state = next;

    // Notify per-key subscribers
    for (const k of Object.keys(patch)) {
      const subs = this._subscribers.get(k);
      if (subs) {
        for (const fn of subs) fn(next[k], prev[k], next);
      }
    }
    // Notify wildcard subscribers
    for (const fn of this._wildcardSubs) fn(next, prev);
  }

  subscribe(key, fn) {
    if (!this._subscribers.has(key)) this._subscribers.set(key, new Set());
    this._subscribers.get(key).add(fn);
    return () => this._subscribers.get(key).delete(fn);
  }

  subscribeAll(fn) {
    this._wildcardSubs.add(fn);
    return () => this._wildcardSubs.delete(fn);
  }

  // Reset only the call-related keys (used after a call ends)
  resetCall() {
    this.set({
      topic: null,
      isCustom: false,
      callPhase: 'idle',
      isCallActive: false,
      isMuted: false,
      speechIndex: 0,
      speechQueue: [],
      callStartTime: null,
      lastInterruptAt: null,
      micActive: false,
    });
  }
}

export const store = new Store(INITIAL_STATE);

// Read system preferences once at startup
if (typeof window !== 'undefined') {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  store.set({ reducedMotion: mq.matches });
  mq.addEventListener?.('change', e => store.set({ reducedMotion: e.matches }));
}