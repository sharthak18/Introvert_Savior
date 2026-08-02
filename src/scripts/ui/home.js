// ═══════════════════════════════════════════════════════════════
// ui/home.js — Topic-grid + search + custom topics
// ═══════════════════════════════════════════════════════════════

import { store } from '../state.js';
import { TOPICS, LANGUAGES } from '../../data/topics.js';
import { customTopicsStorage } from '../storage.js';
import { showModal, closeModal } from '../router.js';

let _searchDebounce = null;

export function renderHome() {
  const lang = store.get('lang');
  applyHomeStrings(lang);
  renderTopicGrid();
  renderCustomGrid();
  attachSearchListeners();
  attachHomeListeners();
}

function applyHomeStrings(lang) {
  const ui = LANGUAGES[lang]?.ui || LANGUAGES.en.ui;
  document.getElementById('home-tagline').textContent = ui.tagline || '';
  document.getElementById('search-input').placeholder = ui.search || '';
  document.getElementById('label-builtin').textContent = ui.builtIn || '';
  document.getElementById('label-custom').textContent = ui.myTopics || '';
  document.getElementById('add-topic-label').textContent = ui.addTopic || '';
  document.getElementById('current-lang-flag').textContent = LANGUAGES[lang]?.flag || '🌐';
}

function renderTopicGrid(filter = '') {
  const grid = document.getElementById('topics-grid');
  if (!grid) return;
  const lang = store.get('lang');
  const q = filter.toLowerCase();

  const items = TOPICS.filter(t => {
    const name = (t.name[lang] || t.name.en || '').toLowerCase();
    return name.includes(q) || t.persona?.toLowerCase().includes(q);
  });

  grid.innerHTML = items.map(t => {
    const name = t.name[lang] || t.name.en;
    return `
      <div class="topic-card" role="listitem" tabindex="0"
           data-id="${t.id}" data-source="builtin"
           style="--tc-color:${t.color}; --tc-grad:linear-gradient(135deg,${t.color}22,transparent)"
           aria-label="Call about ${escapeHtml(name)} with ${escapeHtml(t.persona)}">
        <span class="tc-emoji">${t.icon}</span>
        <div class="tc-name">${escapeHtml(name)}</div>
        <div class="tc-persona">with ${escapeHtml(t.persona)}</div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.topic-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      const topic = TOPICS.find(t => t.id === id);
      if (topic) {
        import('../call/flow.js').then(m => m.startCall(topic, false));
      }
    });
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
      }
    });
  });
}

function renderCustomGrid() {
  const grid = document.getElementById('custom-topics-grid');
  const section = document.getElementById('custom-section');
  if (!grid || !section) return;
  const lang = store.get('lang');

  // Load from storage at render-time so we never get drift.
  const custom = store.get('customTopics') ?? [];

  if (custom.length === 0) {
    section.style.display = 'none';
    return;
  }
  section.style.display = 'block';

  grid.innerHTML = custom.map(t => `
    <div class="topic-card" role="listitem" tabindex="0"
         data-cid="${t.id}" data-source="custom"
         style="--tc-color:${t.color}; --tc-grad:linear-gradient(135deg,${t.color}22,transparent)"
         aria-label="Custom topic: ${escapeHtml(t.name)}">
      <button class="tc-delete" data-cid="${t.id}" aria-label="Delete ${escapeHtml(t.name)}" title="Delete">✕</button>
      <span class="tc-emoji">${t.icon}</span>
      <div class="tc-name">${escapeHtml(t.name)}</div>
      <div class="tc-persona">with ${escapeHtml(t.persona)}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.topic-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.tc-delete')) return;
      const cid = card.dataset.cid;
      const topic = custom.find(t => t.id === cid);
      if (topic) {
        import('../call/flow.js').then(m => m.startCall(topic, true));
      }
    });
  });

  grid.querySelectorAll('.tc-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const cid = btn.dataset.cid;
      const next = custom.filter(t => t.id !== cid);
      store.set({ customTopics: next });
      customTopicsStorage.save(next);
      renderCustomGrid();
    });
  });
}

function attachSearchListeners() {
  const input = document.getElementById('search-input');
  const clear = document.getElementById('search-clear');
  if (!input || input._wired) return;
  input._wired = true;

  input.addEventListener('input', e => {
    clearTimeout(_searchDebounce);
    _searchDebounce = setTimeout(() => {
      renderTopicGrid(e.target.value);
      clear.classList.toggle('hidden', !e.target.value);
    }, 180);
  });

  clear.addEventListener('click', () => {
    input.value = '';
    renderTopicGrid('');
    clear.classList.add('hidden');
    input.focus();
  });
}

function attachHomeListeners() {
  const changeLang = document.getElementById('btn-change-lang');
  if (changeLang && !changeLang._wired) {
    changeLang._wired = true;
    changeLang.addEventListener('click', openLangModal);
  }
  const add = document.getElementById('btn-add-topic');
  if (add && !add._wired) {
    add._wired = true;
    add.addEventListener('click', openAddTopicModal);
  }
}

// ── Add-topic modal ────────────────────────────────────────

const EMOJI_OPTIONS = [
  '💬','🌟','🎯','🚀','💡','🌈','🏠','🌸','⚡','🔥',
  '💎','🎁','🌙','☀️','🌊','🦋','🎪','🌺','💫','🍀',
  '🧩','🎲','🌻','🦄','🎸','🍵','✨','🌴','🏔️','🎠',
];
const COLOR_OPTIONS = [
  '#7c3aed','#0ea5e9','#10b981','#f59e0b','#ef4444',
  '#ec4899','#8b5cf6','#06b6d4','#84cc16','#f97316',
  '#14b8a6','#f43f5e','#6366f1','#d946ef','#0284c7',
];

export function openAddTopicModal() {
  store.set({ selectedEmoji: '💬', selectedColor: '#7c3aed' });

  const ui = LANGUAGES[store.get('lang')]?.ui || LANGUAGES.en.ui;
  document.getElementById('modal-add-title').textContent = ui.addTopic || 'Add Your Topic';

  document.getElementById('input-topic-name').value = '';
  document.getElementById('input-persona-name').value = '';

  renderEmojiPicker();
  renderColorPicker();

  showModal('modal-add-topic');
}

function renderEmojiPicker() {
  const grid = document.getElementById('emoji-picker');
  const selected = store.get('selectedEmoji');
  grid.innerHTML = EMOJI_OPTIONS.map(e => `
    <div class="emoji-opt${e === selected ? ' selected' : ''}"
         data-emoji="${e}" role="option" tabindex="0" aria-label="${e}">${e}</div>
  `).join('');
  grid.querySelectorAll('.emoji-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      store.set({ selectedEmoji: opt.dataset.emoji });
      renderEmojiPicker();
    });
    opt.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.click(); }
    });
  });
}

function renderColorPicker() {
  const grid = document.getElementById('color-picker');
  const selected = store.get('selectedColor');
  grid.innerHTML = COLOR_OPTIONS.map(c => `
    <div class="color-swatch${c === selected ? ' selected' : ''}"
         data-color="${c}" style="background:${c}"
         role="option" tabindex="0" aria-label="Color ${c}"></div>
  `).join('');
  grid.querySelectorAll('.color-swatch').forEach(opt => {
    opt.addEventListener('click', () => {
      store.set({ selectedColor: opt.dataset.color });
      renderColorPicker();
    });
  });
}

export function saveNewTopic() {
  const nameEl = document.getElementById('input-topic-name');
  const personaEl = document.getElementById('input-persona-name');
  const name = nameEl.value.trim();
  const persona = personaEl.value.trim() || 'Friend';
  if (!name) {
    nameEl.classList.add('error');
    nameEl.focus();
    setTimeout(() => nameEl.classList.remove('error'), 2000);
    return;
  }

  const topic = {
    id: `custom_${Date.now()}`,
    name,
    persona,
    icon: store.get('selectedEmoji'),
    color: store.get('selectedColor'),
  };

  const list = [...(store.get('customTopics') ?? []), topic];
  store.set({ customTopics: list });
  customTopicsStorage.save(list);
  renderCustomGrid();
  closeModal('modal-add-topic');
}

// ── Language modal ─────────────────────────────────────────

export function openLangModal() {
  const grid = document.getElementById('lang-options-grid');
  const current = store.get('lang');
  grid.innerHTML = Object.entries(LANGUAGES).map(([code, lang]) => `
    <div class="lang-option${code === current ? ' active' : ''}"
         data-lang="${code}" role="option" tabindex="0"
         aria-selected="${code === current}">
      <div class="lo-flag">${lang.flag}</div>
      <div class="lo-name">${escapeHtml(lang.name)}</div>
      <div class="lo-native">${escapeHtml(lang.native)}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.lang-option').forEach(opt => {
    opt.addEventListener('click', async () => {
      const code = opt.dataset.lang;
      const { setLang, applyDirection } = await import('../i18n.js');
      setLang(code);
      applyDirection(code);
      closeModal('modal-language');
      renderHome();
    });
    opt.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.click(); }
    });
  });

  showModal('modal-language');
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}