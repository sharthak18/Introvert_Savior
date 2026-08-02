// ═══════════════════════════════════════════════════════════════
// router.js — Screen navigation
//
// Centralizing all screen transitions in one place means:
//   - One function to log every transition for debugging.
//   - We can hook analytics (if ever added) in one place.
//   - The CSS-driven animation pattern stays consistent.
// ═══════════════════════════════════════════════════════════════

import { store } from './state.js';

const SCREENS = ['splash', 'language', 'home', 'call', 'postcall'];

let _previous = null;

export function showScreen(name) {
  if (!SCREENS.includes(name)) {
    console.warn(`[router] unknown screen: ${name}`);
    return;
  }

  const active = document.querySelector('.screen.active');
  _previous = active?.id?.replace('screen-', '') ?? null;

  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(`screen-${name}`);
  if (el) el.classList.add('active');

  store.set({ currentScreen: name });
}

export function getPreviousScreen() {
  return _previous;
}

export function showModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.style.display = 'flex';
  // Focus first focusable element
  requestAnimationFrame(() => {
    const focusable = el.querySelector('input, button, [tabindex="0"]');
    focusable?.focus();
  });
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.style.display = '';
}