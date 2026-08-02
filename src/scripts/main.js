// ═══════════════════════════════════════════════════════════════
// main.js — Bootstrap & wire-up
//
// Replaces the monolithic app.js from the legacy code.
//
// Module map:
//   state     — single source of truth (pub/sub)
//   storage   — localStorage wrappers
//   router    — screen navigation
//   i18n      — languages, UI strings
//   audio/*   — engine (playback), vad (mic), spotted (cue phrases)
//   call/*    — call/flow.js: the dialogue state machine
//   ui/*      — screen-specific renderers
//   data/*    — built-in topic catalogue
// ═══════════════════════════════════════════════════════════════

import { store } from './state.js';
import {
  langStorage,
  customTopicsStorage,
  prefs as prefsStore,
  onboarded,
} from './storage.js';
import { showScreen, showModal, closeModal } from './router.js';
import { setLang, applyDirection, listLangs, apply as applyI18n } from './i18n.js';
import { renderHome, openAddTopicModal, openLangModal, saveNewTopic } from './ui/home.js';
import { wireCallScreen, wirePostCallScreen } from './ui/call.js';

// ── Wire up DOM ready ────────────────────────────────────────

async function boot() {
  // 1. Load persisted state.
  const savedLang = langStorage.load();
  const custom = customTopicsStorage.load();
  const prefs = prefsStore.load();

  store.set({
    lang: savedLang || 'en',
    customTopics: custom,
  });

  // 2. Register service worker (PWA).
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./public/sw.js').catch(() => {});
  }

  // 3. Splash → language selection (or home, if onboarded).
  showScreen('splash');
  applyDirection(store.get('lang'));

  // 4. Wire static listeners that don't depend on screen state.
  wireStaticListeners();

  // 5. After splash, route.
  setTimeout(() => {
    if (savedLang) {
      showScreen('home');
      renderHome();
      applyI18n();
    } else {
      showScreen('language');
      renderLanguagePicker();
    }
  }, 2200);

  // 6. Wire call-screen listeners lazily (the screen has heavy DOM).
  wireCallScreen();
  wirePostCallScreen();
}

function renderLanguagePicker() {
  const grid = document.getElementById('lang-grid');
  const langs = listLangs();
  grid.innerHTML = langs.map(({ code, name, native, flag }) => `
    <div class="lang-card" role="option" tabindex="0" data-lang="${code}"
         aria-label="${name} — ${native}">
      <div class="lang-card-flag">${flag}</div>
      <div class="lang-card-name">${name}</div>
      <div class="lang-card-native">${native}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.lang-card').forEach(card => {
    const select = () => {
      const code = card.dataset.lang;
      setLang(code);
      applyDirection(code);
      onboarded.mark();
      showScreen('home');
      renderHome();
      applyI18n();
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
    });
  });
}

function wireStaticListeners() {
  // Modal close buttons
  document.getElementById('btn-close-add-modal')
    ?.addEventListener('click', () => closeModal('modal-add-topic'));
  document.getElementById('btn-cancel-topic')
    ?.addEventListener('click', () => closeModal('modal-add-topic'));
  document.getElementById('btn-save-topic')
    ?.addEventListener('click', saveNewTopic);
  document.getElementById('btn-close-lang-modal')
    ?.addEventListener('click', () => closeModal('modal-language'));

  // Overlay click closes modals
  document.getElementById('modal-add-topic')
    ?.addEventListener('click', e => {
      if (e.target.id === 'modal-add-topic') closeModal('modal-add-topic');
    });
  document.getElementById('modal-language')
    ?.addEventListener('click', e => {
      if (e.target.id === 'modal-language') closeModal('modal-language');
    });

  // Prevent scroll during active call (touch).
  document.getElementById('screen-call')?.addEventListener('touchmove', e => {
    e.preventDefault();
  }, { passive: false });

  // Keyboard accessibility for topic cards (legacy fallback — also handled
  // per-render in ui/home.js).
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && document.activeElement?.classList?.contains('topic-card')) {
      document.activeElement.click();
    }
  });

  // Re-acquire wake lock on visibility change if call active.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && store.get('isCallActive')) {
      acquireWakeLock();
    }
  });
}

// Wake lock — keep the screen on during a call.
let _wakeLock = null;
async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    _wakeLock = await navigator.wakeLock.request('screen');
  } catch (e) {}
}
export function releaseWakeLock() {
  _wakeLock?.release?.().catch(() => {});
  _wakeLock = null;
}

// ── Boot ─────────────────────────────────────────────────────

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}