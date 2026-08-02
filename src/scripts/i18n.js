// ═══════════════════════════════════════════════════════════════
// i18n.js — Language loading and UI string resolution
//
// Design notes:
//   - Languages are loaded from data/languages.js (built-in).
//   - Custom UI strings can override built-ins if a user uploads a
//     community translation later (out of scope for v1, designed in).
//   - `apply()` walks the DOM for any [data-i18n] or [data-i18n-placeholder]
//     element and replaces text content. This keeps markup clean.
// ═══════════════════════════════════════════════════════════════

import { store } from './state.js';
import { langStorage } from './storage.js';

// Imported from the legacy conversations.js during v1 to keep content
// untouched. Will be migrated in Phase 3.
import { LANGUAGES } from '../../conversations.js';

const LANG_DATA = LANGUAGES;

export function getLang(code) {
  return LANG_DATA[code] || LANG_DATA.en;
}

export function listLangs() {
  return Object.entries(LANG_DATA).map(([code, data]) => ({ code, ...data }));
}

export function setLang(code) {
  if (!LANG_DATA[code]) {
    console.warn(`[i18n] unknown language code: ${code}`);
    return;
  }
  store.set({ lang: code });
  langStorage.save(code);
  applyDirection(code);
  apply();
}

export function applyDirection(code) {
  const lang = LANG_DATA[code];
  if (!lang) return;
  document.documentElement.lang = code;
  document.documentElement.dir = lang.dir || 'ltr';
}

// Walk the DOM and replace [data-i18n="key"] text content.
// Caller can register any additional string dictionary per screen.
export function apply(extraStrings = {}) {
  const ui = { ...LANG_DATA[store.get('lang')]?.ui, ...extraStrings };

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    if (ui[key] != null) {
      // Preserve child elements (icons inside buttons).
      const icons = el.querySelectorAll('svg, .add-icon');
      if (icons.length) {
        // Replace only text nodes.
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        let node;
        const parts = [];
        while ((node = walker.nextNode())) parts.push(node);
        parts.forEach(n => n.remove());
        el.insertBefore(document.createTextNode(ui[key]), el.firstChild);
      } else {
        el.textContent = ui[key];
      }
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.dataset.i18nPlaceholder;
    if (ui[key] != null) el.placeholder = ui[key];
  });

  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    const key = el.dataset.i18nAria;
    if (ui[key] != null) el.setAttribute('aria-label', ui[key]);
  });
}

export { LANG_DATA };