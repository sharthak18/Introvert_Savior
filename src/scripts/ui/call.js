// ═══════════════════════════════════════════════════════════════
// ui/call.js — Wires call-screen DOM events to call/flow.js
// ═══════════════════════════════════════════════════════════════

import * as flow from '../call/flow.js';

let _wired = false;

export function wireCallScreen() {
  if (_wired) return;
  _wired = true;

  const end = document.getElementById('btn-end-call');
  const mute = document.getElementById('btn-mute');
  const speaker = document.getElementById('btn-speaker');
  const screen = document.getElementById('screen-call');

  end?.addEventListener('click', () => flow.endCall());
  mute?.addEventListener('click', () => flow.toggleMute());

  speaker?.addEventListener('click', () => {
    const pressed = speaker.getAttribute('aria-pressed') === 'true';
    speaker.setAttribute('aria-pressed', String(!pressed));
    speaker.classList.toggle('active', !pressed);
    // We don't actually route audio to a specific output on web —
    // this is purely a visual state indicator for accessibility.
  });

  // Tap-to-interrupt on the call screen (whole-area listener).
  if (screen) {
    let lastTap = 0;
    screen.addEventListener('click', e => {
      // Don't trigger on control buttons.
      if (e.target.closest('.call-controls') || e.target.closest('button')) return;
      const now = Date.now();
      if (now - lastTap < 300) return;
      lastTap = now;
      flow.userInterrupt();
    });
  }
}

export function wirePostCallScreen() {
  if (document.getElementById('btn-call-again')._wired) return;
  document.getElementById('btn-call-again')._wired = true;
  document.getElementById('btn-back-home')._wired = true;

  document.getElementById('btn-call-again').addEventListener('click', async () => {
    const { store } = await import('../state.js');
    const topic = store.get('topic');
    if (topic) flow.startCall(topic, store.get('isCustom'));
  });

  document.getElementById('btn-back-home').addEventListener('click', async () => {
    const { showScreen } = await import('../router.js');
    const { renderHome } = await import('./home.js');
    showScreen('home');
    renderHome();
  });
}