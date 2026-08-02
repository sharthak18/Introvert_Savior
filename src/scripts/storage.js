// ═══════════════════════════════════════════════════════════════
// storage.js — Persistence layer
//
// Why localStorage (not IndexedDB) for v1:
//   - The only thing we persist is custom topics + a small preferences blob.
//   - All under 20KB. localStorage is synchronous, debuggable, and reliable.
//   - IndexedDB adds significant complexity for no v1 benefit.
//
// What we DO NOT persist:
//   - Call history. Out of scope for a privacy-first tool. None.
//   - Mic data. The mic stream never reaches our code in any persisted form.
// ═══════════════════════════════════════════════════════════════

const KEYS = Object.freeze({
  LANG: 'ease_lang',
  CUSTOM_TOPICS: 'ease_custom_topics',
  PREFS: 'ease_prefs',
  AUDIO_ENGINE: 'ease_audio_engine',
  ONBOARDED: 'ease_onboarded',
});

export function getJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

export function setJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // Quota exceeded or storage disabled. Fail silently — non-critical.
  }
}

export function getString(key, fallback = '') {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch (e) {
    return fallback;
  }
}

export function setString(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {}
}

export function remove(key) {
  try { localStorage.removeItem(key); } catch (e) {}
}

// Higher-level domain helpers — import these in app code.

export const prefs = {
  load() {
    return getJSON(KEYS.PREFS, { reducedMotion: false });
  },
  save(p) { setJSON(KEYS.PREFS, p); },
};

export const langStorage = {
  load() { return getString(KEYS.LANG, ''); },
  save(code) { setString(KEYS.LANG, code); },
};

export const customTopicsStorage = {
  load() {
    return getJSON(KEYS.CUSTOM_TOPICS, []);
  },
  save(list) { setJSON(KEYS.CUSTOM_TOPICS, list); },
};

export const audioEnginePref = {
  load() { return getString(KEYS.AUDIO_ENGINE, 'auto'); },
  save(value) { setString(KEYS.AUDIO_ENGINE, value); },
};

export const onboarded = {
  load() { return getString(KEYS.ONBOARDED, '') === 'yes'; },
  mark() { setString(KEYS.ONBOARDED, 'yes'); },
};

export const STORAGE_KEYS = KEYS;