// ═══════════════════════════════════════════════════════════════
// data/topics.js — Built-in topic catalogue
//
// Phase 1 keeps the 20 existing topics from the original conversations.js.
// Each topic now exposes:
//   - id, icon, color, persona
//   - name: { en, hi, ... }
//   - script: [ { text, listen } ]   ← the "medium" depth default
//   - depths: { light, deep }        ← optional shorter / longer variants
//
// Phase 3 will replace this with a hand-curated set with richer dialogue
// trees and proper situational topics.
// ═══════════════════════════════════════════════════════════════

// Lightweight local copy so we don't depend on the legacy global for ESM.
// Phase 3 will rewrite these with the planned 24-topic expansion.
import { TOPICS as LEGACY_TOPICS, LANGUAGES } from '../../../conversations.js';

export { LANGUAGES };

export const TOPICS = LEGACY_TOPICS.map(t => ({
  ...t,
  depths: {
    light: t.script?.slice(0, Math.ceil(t.script.length / 2)),
    deep:  t.script, // placeholder — Phase 3 will add a deeper variant
  },
}));

export function getTopic(id) {
  return TOPICS.find(t => t.id === id);
}

export function searchTopics(query, lang) {
  const q = (query || '').toLowerCase();
  if (!q) return TOPICS;
  return TOPICS.filter(t => {
    const name = (t.name[lang] || t.name.en || '').toLowerCase();
    return name.includes(q) || t.persona?.toLowerCase().includes(q);
  });
}