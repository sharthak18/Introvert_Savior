// ═══════════════════════════════════════
// EASE — APP.JS — Main Application Logic
// ═══════════════════════════════════════

// ──── STATE ────
const state = {
  ttsWorks: null,       // null=unknown, true=working, false=broken
  lang: 'en',
  topic: null,          // current topic object (built-in or custom)
  isCustom: false,
  isCallActive: false,
  isMuted: false,
  speechIndex: 0,
  speechQueue: [],
  callStartTime: null,
  timerInterval: null,
  listenTimer: null,
  wakeLock: null,
  customTopics: [],
  selectedEmoji: '💬',
  selectedColor: '#7c3aed',
  voices: [],
  progressTimer: null,
};

// Global audio element to bypass strict autoplay policies
window._activeAudio = new Audio();

// ──── EMOJI & COLOR OPTIONS ────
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

// ═══════════════════════════════════════
// INIT
// ═══════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
  loadStoredData();
  registerSW();
  loadVoices();
  setupAllEventListeners();

  // Show splash, then route
  showScreen('splash');
  setTimeout(() => {
    const savedLang = localStorage.getItem('ease_lang');
    if (savedLang && LANGUAGES[savedLang]) {
      state.lang = savedLang;
      applyLangDirection();
      showScreen('home');
      renderHome();
    } else {
      showScreen('language');
      renderLangScreen();
    }
  }, 2200);
});

// ═══════════════════════════════════════
// SERVICE WORKER
// ═══════════════════════════════════════
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

// ═══════════════════════════════════════
// VOICE LOADING
// ═══════════════════════════════════════
function loadVoices() {
  state.ttsWorks = true;
  state.voices = [{name: 'Google TTS', lang: 'en-US'}];
}

function testTTS(callback) {
  setTimeout(() => callback(true), 100);
}

function getBestVoice(langCode) {
  if (!state.voices.length) return null;
  const prefix = langCode.split('-')[0].toLowerCase();
  
  // 1. Try to find a high-quality/natural voice first
  let v = state.voices.find(v => v.lang.toLowerCase().startsWith(prefix) && 
    (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Premium') || v.name.includes('Microsoft')));
    
  // 2. Try exact language match
  if (!v) v = state.voices.find(v => v.lang.toLowerCase() === langCode.toLowerCase());
  
  // 3. Try generic prefix match
  if (!v) v = state.voices.find(v => v.lang.toLowerCase().startsWith(prefix));
  
  return v || null;
}

// ═══════════════════════════════════════
// LOCAL STORAGE
// ═══════════════════════════════════════
function loadStoredData() {
  try {
    const saved = localStorage.getItem('ease_custom_topics');
    if (saved) state.customTopics = JSON.parse(saved);
  } catch (e) {}
}

function saveCustomTopics() {
  localStorage.setItem('ease_custom_topics', JSON.stringify(state.customTopics));
}

// ═══════════════════════════════════════
// SCREEN NAVIGATION
// ═══════════════════════════════════════
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(`screen-${name}`);
  if (el) el.classList.add('active');
}

function applyLangDirection() {
  const lang = LANGUAGES[state.lang];
  if (lang) {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = lang.dir || 'ltr';
  }
}

// ═══════════════════════════════════════
// LANGUAGE SCREEN
// ═══════════════════════════════════════
function renderLangScreen() {
  const grid = document.getElementById('lang-grid');
  grid.innerHTML = Object.entries(LANGUAGES).map(([code, lang]) => `
    <div class="lang-card" role="option" tabindex="0" data-lang="${code}"
         aria-label="${lang.name} — ${lang.native}">
      <div class="lang-card-flag">${lang.flag}</div>
      <div class="lang-card-name">${lang.name}</div>
      <div class="lang-card-native">${lang.native}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.lang-card').forEach(card => {
    const select = () => {
      state.lang = card.dataset.lang;
      localStorage.setItem('ease_lang', state.lang);
      applyLangDirection();
      showScreen('home');
      renderHome();
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') select(); });
  });
}

// ═══════════════════════════════════════
// HOME SCREEN
// ═══════════════════════════════════════
function renderHome() {
  const ui = LANGUAGES[state.lang]?.ui || LANGUAGES.en.ui;
  const lang = LANGUAGES[state.lang] || LANGUAGES.en;

  // Update UI strings
  document.getElementById('home-tagline').textContent = ui.tagline;
  document.getElementById('search-input').placeholder = ui.search;
  document.getElementById('label-builtin').textContent = ui.builtIn;
  document.getElementById('label-custom').textContent = ui.myTopics;
  document.getElementById('add-topic-label').textContent = ui.addTopic;
  document.getElementById('current-lang-flag').textContent = lang.flag;

  renderTopicGrid();
  renderCustomGrid();

  // Speech support is now based on HTML5 Audio (Google TTS)
  if (typeof Audio === 'undefined') {
    document.getElementById('no-speech-banner-home').classList.remove('hidden');
  }
}

function renderTopicGrid(filter = '') {
  const grid = document.getElementById('topics-grid');
  const q = filter.toLowerCase();

  const filtered = TOPICS.filter(t => {
    const name = (t.name[state.lang] || t.name.en).toLowerCase();
    return name.includes(q) || t.persona.toLowerCase().includes(q);
  });

  grid.innerHTML = filtered.map(t => buildTopicCard(t)).join('');

  grid.querySelectorAll('.topic-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      const topic = TOPICS.find(t => t.id === id);
      if (topic) startCall(topic, false);
    });
  });
}

function buildTopicCard(t) {
  const name = t.name[state.lang] || t.name.en;
  return `
    <div class="topic-card" role="listitem" tabindex="0" data-id="${t.id}"
         style="--tc-color:${t.color};--tc-grad:linear-gradient(135deg,${t.color}22,transparent)"
         aria-label="Call about ${name} with ${t.persona}">
      <span class="tc-emoji">${t.icon}</span>
      <div class="tc-name">${name}</div>
      <div class="tc-persona">with ${t.persona}</div>
    </div>
  `;
}

function renderCustomGrid() {
  const grid = document.getElementById('custom-topics-grid');
  const section = document.getElementById('custom-section');
  const ui = LANGUAGES[state.lang]?.ui || LANGUAGES.en.ui;

  if (state.customTopics.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'block';
  document.getElementById('label-custom').textContent = ui.myTopics;

  grid.innerHTML = state.customTopics.map(t => `
    <div class="topic-card" role="listitem" tabindex="0" data-cid="${t.id}"
         style="--tc-color:${t.color};--tc-grad:linear-gradient(135deg,${t.color}22,transparent)"
         aria-label="Custom topic: ${t.name}">
      <button class="tc-delete" data-cid="${t.id}" aria-label="Delete ${t.name}" title="Delete">✕</button>
      <span class="tc-emoji">${t.icon}</span>
      <div class="tc-name">${t.name}</div>
      <div class="tc-persona">with ${t.persona}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.topic-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.tc-delete')) return;
      const cid = card.dataset.cid;
      const topic = state.customTopics.find(t => t.id === cid);
      if (topic) startCall(topic, true);
    });
  });

  grid.querySelectorAll('.tc-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const cid = btn.dataset.cid;
      state.customTopics = state.customTopics.filter(t => t.id !== cid);
      saveCustomTopics();
      renderCustomGrid();
    });
  });
}

// ═══════════════════════════════════════
// CALL ENGINE
// ═══════════════════════════════════════
function startCall(topic, isCustom) {
  // Unlock audio context by playing a silent audio string on the blessed element
  window._activeAudio.src = 'data:audio/mp3;base64,//OExAAAAANIAAAAAExBTUUzLjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';
  window._activeAudio.volume = 0.01;
  window._activeAudio.play().catch(()=>{});

  state.topic = topic;
  state.isCustom = isCustom;
  state.isCallActive = false;
  state.isMuted = false;
  state.speechIndex = 0;

  const name = isCustom ? topic.persona : topic.persona;
  const emoji = topic.icon;
  const color = topic.color;

  // Update call UI
  document.getElementById('call-name').textContent = name;
  document.getElementById('avatar-emoji').textContent = emoji;
  document.getElementById('call-timer').textContent = '0:00';
  document.getElementById('call-status-text').textContent =
    LANGUAGES[state.lang]?.ui.connecting || 'Connecting';
  setTranscript('connecting');

  const callBanner = document.getElementById('no-speech-banner-call');
  callBanner.textContent = '🔇 Voice not supported — text mode active.';
  callBanner.classList.add('hidden');

  // Theme call screen with topic color
  const callScreen = document.getElementById('screen-call');
  callScreen.style.setProperty('--cb-color', color);
  callScreen.style.setProperty('--cb-glow', color + '44');
  document.querySelector('.call-bg-blob').style.setProperty(
    '--cb-color', color + '44'
  );

  // Reset wave
  setWave('idle');

  // Reset mute button
  const mutebtn = document.getElementById('btn-mute');
  mutebtn.classList.remove('active');
  mutebtn.setAttribute('aria-pressed', 'false');

  showScreen('call');
  requestWakeLock();

  // Vibrate on connect
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);

  // Ringing phase → connect
  setTimeout(() => {
    if (document.getElementById('screen-call').classList.contains('active')) {
      connectCall();
    }
  }, 1600);
}

function connectCall() {
  state.isCallActive = true;
  state.callStartTime = Date.now();

  document.getElementById('call-status-text').textContent =
    LANGUAGES[state.lang]?.ui.activeCall || 'Active Call';

  startTimer();
  setWave('idle');

  // Build script
  if (state.isCustom) {
    state.speechQueue = [...(LANGUAGES[state.lang]?.comfortScript || LANGUAGES.en.comfortScript)];
  } else {
    const topic = state.topic;
    if (state.lang === 'en' && topic.script) {
      state.speechQueue = [...topic.script];
    } else {
      state.speechQueue = [...(LANGUAGES[state.lang]?.comfortScript || LANGUAGES.en.comfortScript)];
    }
  }

  // Test if TTS actually works before starting
  if (state.ttsWorks === null) {
    setTranscriptStatus('🔊 Checking audio...');
    testTTS(works => {
      state.ttsWorks = works;
      if (!works) showNoVoiceBanner();
      if (state.isCallActive) speakNext();
    });
  } else {
    speakNext();
  }
}

function showNoVoiceBanner() {
  const banner = document.getElementById('no-speech-banner-call');
  banner.textContent = '🔇 Voice unavailable — text mode active. Check your connection or try again later.';
  banner.classList.remove('hidden');
}

function speakNext() {
  if (!state.isCallActive) return;

  // Loop the queue
  if (state.speechIndex >= state.speechQueue.length) {
    state.speechIndex = 0;
    // Longer pause before looping
    state.listenTimer = setTimeout(() => speakNext(), 4000);
    return;
  }

  const line = state.speechQueue[state.speechIndex];
  speakLine(line.text, line.listen);
}

function speakLine(text, listenDuration) {
  if (!state.isCallActive) return;

  updateTranscript(text);

  // If TTS is broken/muted — use text-only mode with visual progress
  if (state.ttsWorks === false || state.isMuted) {
    textOnlyMode(text, listenDuration);
    return;
  }

  setWave('active');
  if (window._activeAudio) {
    window._activeAudio.pause();
    window._activeAudio.src = '';
  }

  const langData = LANGUAGES[state.lang] || LANGUAGES.en;
  const langCode = langData.code.split('-')[0];
  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${langCode}&q=${encodeURIComponent(text)}`;
  
  window._activeAudio.src = url;
  window._activeAudio.volume = 1.0;

  let speechStarted = false;
  const readTime = estimateReadTime(text);

  // Watchdog: if speech doesn't START within 3s, switch to text mode
  const startWatchdog = setTimeout(() => {
    if (!speechStarted && state.isCallActive) {
      state.ttsWorks = false;
      showNoVoiceBanner();
      if (window._activeAudio) window._activeAudio.pause();
      textOnlyMode(text, listenDuration);
    }
  }, 3000);

  // Watchdog: if speech doesn't END within expected time + buffer, force-advance
  const endWatchdog = setTimeout(() => {
    if (state.isCallActive) {
      clearTimeout(startWatchdog);
      if (window._activeAudio) window._activeAudio.pause();
      afterSpeech(listenDuration);
    }
  }, readTime + 6000);

  window._activeAudio.onplay = () => {
    speechStarted = true;
    clearTimeout(startWatchdog);
    setWave('active');
  };

  window._activeAudio.onended = () => {
    clearTimeout(endWatchdog);
    clearTimeout(startWatchdog);
    if (!state.isCallActive) return;
    afterSpeech(listenDuration);
  };

  window._activeAudio.onerror = () => {
    clearTimeout(endWatchdog);
    clearTimeout(startWatchdog);
    if (!state.isCallActive) return;
    
    // Fallback gracefully to text mode if audio fails (e.g., rate limit)
    state.ttsWorks = false;
    showNoVoiceBanner();
    textOnlyMode(text, listenDuration);
  };

  window._activeAudio.play().catch(e => {
    window._activeAudio.onerror();
  });
}

function afterSpeech(listenDuration) {
  if (!state.isCallActive) return;
  setWave('listening');
  showListenPrompt(listenDuration);
  state.listenTimer = setTimeout(() => {
    if (!state.isCallActive) return;
    setWave('idle');
    hideListenPrompt();
    setTimeout(() => {
      state.speechIndex++;
      speakNext();
    }, 300);
  }, listenDuration);
}

// Text-only mode: show text with a reading-time progress bar, then listen phase
function textOnlyMode(text, listenDuration) {
  const readTime = estimateReadTime(text);
  setWave('idle');
  showProgressBar(readTime);

  state.listenTimer = setTimeout(() => {
    if (!state.isCallActive) return;
    hideProgressBar();
    setWave('listening');
    showListenPrompt(listenDuration);
    state.listenTimer = setTimeout(() => {
      if (!state.isCallActive) return;
      setWave('idle');
      hideListenPrompt();
      state.speechIndex++;
      speakNext();
    }, listenDuration);
  }, readTime);
}

function estimateReadTime(text) {
  // Average reading speed ~200wpm → ~3.3 chars/sec. Add buffer.
  return Math.max(2000, (text.length / 3.5) * 1000);
}

// ═══════════════════════════════════════
// CALL UI HELPERS
// ═══════════════════════════════════════
function setWave(state_) {
  const wave = document.getElementById('sound-wave');
  wave.className = 'sound-wave' + (state_ === 'idle' ? ' idle' : state_ === 'listening' ? ' listening' : '');
}

function updateTranscript(text) {
  const box = document.getElementById('transcript-box');
  box.innerHTML = `<p class="transcript-line">${escapeHtml(text)}</p>
    <div class="progress-bar-wrap hidden" id="progress-bar-wrap">
      <div class="progress-bar" id="progress-bar"></div>
    </div>
    <div class="listen-prompt hidden" id="listen-prompt">🎤 Your turn...</div>`;
}

function setTranscriptStatus(msg) {
  const box = document.getElementById('transcript-box');
  box.innerHTML = `<span class="transcript-placeholder">${escapeHtml(msg)}</span>`;
}

function setTranscript(mode) {
  const box = document.getElementById('transcript-box');
  const ph = mode === 'connecting'
    ? (LANGUAGES[state.lang]?.ui.connecting || 'Connecting') + '...'
    : '...';
  box.innerHTML = `<span class="transcript-placeholder">${ph}</span>`;
}

function showProgressBar(durationMs) {
  const wrap = document.getElementById('progress-bar-wrap');
  const bar = document.getElementById('progress-bar');
  if (!wrap || !bar) return;
  wrap.classList.remove('hidden');
  bar.style.transition = 'none';
  bar.style.width = '0%';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bar.style.transition = `width ${durationMs}ms linear`;
      bar.style.width = '100%';
    });
  });
}

function hideProgressBar() {
  const wrap = document.getElementById('progress-bar-wrap');
  if (wrap) wrap.classList.add('hidden');
}

function showListenPrompt(durationMs) {
  const el = document.getElementById('listen-prompt');
  if (el) {
    el.classList.remove('hidden');
    // Countdown in prompt
    let remaining = Math.ceil(durationMs / 1000);
    el.textContent = `🎤 Your turn... (${remaining}s)`;
    const countdown = setInterval(() => {
      remaining--;
      if (remaining > 0) {
        el.textContent = `🎤 Your turn... (${remaining}s)`;
      } else {
        clearInterval(countdown);
      }
    }, 1000);
  }
}

function hideListenPrompt() {
  const el = document.getElementById('listen-prompt');
  if (el) el.classList.add('hidden');
}

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ═══════════════════════════════════════
// TIMER
// ═══════════════════════════════════════
function startTimer() {
  state.timerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - state.callStartTime) / 1000);
    const m = Math.floor(elapsed / 60);
    const s = elapsed % 60;
    document.getElementById('call-timer').textContent = `${m}:${s.toString().padStart(2,'0')}`;
  }, 1000);
}

function getCallDuration() {
  if (!state.callStartTime) return '0:00';
  const elapsed = Math.floor((Date.now() - state.callStartTime) / 1000);
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return `${m}:${s.toString().padStart(2,'0')}`;
}

// ═══════════════════════════════════════
// END CALL
// ═══════════════════════════════════════
function endCall() {
  const duration = getCallDuration();
  state.isCallActive = false;

  clearInterval(state.timerInterval);
  clearTimeout(state.listenTimer);

  if (window._activeAudio) {
    window._activeAudio.pause();
    window._activeAudio.src = '';
  }

  releaseWakeLock();
  if (navigator.vibrate) navigator.vibrate([100, 50, 100]);

  // Post-call screen
  const ui = LANGUAGES[state.lang]?.ui || LANGUAGES.en.ui;
  document.getElementById('postcall-title').textContent = ui.postcallTitle || "That was lovely!";
  document.getElementById('postcall-msg').textContent = ui.postcallMsg || "Hope you're feeling more at ease. 💙";
  document.getElementById('stat-duration').textContent = duration;
  document.getElementById('stat-dur-label').textContent = ui.durationLabel || "Duration";
  document.getElementById('stat-top-label').textContent = ui.topicStat || "Topic";
  document.getElementById('btn-call-again').textContent = ui.callAgain || "Call Again";
  document.getElementById('btn-back-home').textContent = ui.backHome || "Back to Topics";

  const topicName = state.isCustom
    ? state.topic.name
    : (state.topic?.name?.[state.lang] || state.topic?.name?.en || '—');
  document.getElementById('stat-topic-name').textContent = topicName;

  showScreen('postcall');
}

// ═══════════════════════════════════════
// MUTE / SPEAKER
// ═══════════════════════════════════════
function toggleMute() {
  state.isMuted = !state.isMuted;
  const btn = document.getElementById('btn-mute');
  btn.classList.toggle('active', state.isMuted);
  btn.setAttribute('aria-pressed', String(state.isMuted));

  if (window._activeAudio) {
    window._activeAudio.muted = state.isMuted;
  }

  // Toggle mic icon
  const icon = document.getElementById('mute-icon');
  icon.innerHTML = state.isMuted
    ? `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`
    : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2a3 3 0 0 1 3 3v7a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`;

  const label = document.getElementById('mute-label');
  label.textContent = state.isMuted ? 'Unmute' : 'Mute';
}

// ═══════════════════════════════════════
// WAKE LOCK
// ═══════════════════════════════════════
async function requestWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {}
  }
}

function releaseWakeLock() {
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

// Re-acquire wake lock when page becomes visible again
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.isCallActive) {
    requestWakeLock();
  }
});

// ═══════════════════════════════════════
// ADD TOPIC MODAL
// ═══════════════════════════════════════
function openAddTopicModal() {
  state.selectedEmoji = '💬';
  state.selectedColor = '#7c3aed';

  const ui = LANGUAGES[state.lang]?.ui || LANGUAGES.en.ui;
  document.getElementById('modal-add-title').textContent = ui.addTopic || 'Add Your Topic';

  // Reset inputs
  document.getElementById('input-topic-name').value = '';
  document.getElementById('input-persona-name').value = '';
  document.getElementById('input-topic-name').classList.remove('error');

  // Render emoji grid
  const emojiGrid = document.getElementById('emoji-picker');
  emojiGrid.innerHTML = EMOJI_OPTIONS.map(e => `
    <div class="emoji-opt${e === state.selectedEmoji ? ' selected' : ''}" 
         data-emoji="${e}" role="option" tabindex="0" aria-label="${e}">${e}</div>
  `).join('');

  emojiGrid.querySelectorAll('.emoji-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      state.selectedEmoji = opt.dataset.emoji;
      emojiGrid.querySelectorAll('.emoji-opt').forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
    });
  });

  // Render color grid
  const colorGrid = document.getElementById('color-picker');
  colorGrid.innerHTML = COLOR_OPTIONS.map(c => `
    <div class="color-swatch${c === state.selectedColor ? ' selected' : ''}" 
         data-color="${c}" style="background:${c}" 
         role="option" tabindex="0" aria-label="Color ${c}"></div>
  `).join('');

  colorGrid.querySelectorAll('.color-swatch').forEach(sw => {
    sw.addEventListener('click', () => {
      state.selectedColor = sw.dataset.color;
      colorGrid.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
    });
  });

  openModal('modal-add-topic');
}

function saveNewTopic() {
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
    icon: state.selectedEmoji,
    color: state.selectedColor,
  };

  state.customTopics.push(topic);
  saveCustomTopics();
  renderCustomGrid();
  closeModal('modal-add-topic');
}

// ═══════════════════════════════════════
// LANGUAGE MODAL
// ═══════════════════════════════════════
function openLangModal() {
  const grid = document.getElementById('lang-options-grid');
  grid.innerHTML = Object.entries(LANGUAGES).map(([code, lang]) => `
    <div class="lang-option${code === state.lang ? ' active' : ''}" 
         data-lang="${code}" role="option" tabindex="0"
         aria-selected="${code === state.lang}">
      <div class="lo-flag">${lang.flag}</div>
      <div class="lo-name">${lang.name}</div>
      <div class="lo-native">${lang.native}</div>
    </div>
  `).join('');

  grid.querySelectorAll('.lang-option').forEach(opt => {
    opt.addEventListener('click', () => {
      state.lang = opt.dataset.lang;
      localStorage.setItem('ease_lang', state.lang);
      applyLangDirection();
      closeModal('modal-language');
      renderHome();
    });
  });

  openModal('modal-language');
}

// ═══════════════════════════════════════
// MODAL HELPERS
// ═══════════════════════════════════════
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
  document.getElementById(id).style.display = 'flex';
}

function closeModal(id) {
  const el = document.getElementById(id);
  el.classList.add('hidden');
  el.style.display = '';
}

// ═══════════════════════════════════════
// SEARCH
// ═══════════════════════════════════════
let searchDebounce = null;

function handleSearch(val) {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    renderTopicGrid(val);
    const clearBtn = document.getElementById('search-clear');
    clearBtn.classList.toggle('hidden', !val);
  }, 180);
}

// ═══════════════════════════════════════
// EVENT LISTENERS (all in one place)
// ═══════════════════════════════════════
function setupAllEventListeners() {
  // Search
  document.getElementById('search-input').addEventListener('input', e => handleSearch(e.target.value));
  document.getElementById('search-clear').addEventListener('click', () => {
    document.getElementById('search-input').value = '';
    handleSearch('');
  });

  // Language button (home)
  document.getElementById('btn-change-lang').addEventListener('click', openLangModal);

  // Add topic button
  document.getElementById('btn-add-topic').addEventListener('click', openAddTopicModal);

  // Add topic modal actions
  document.getElementById('btn-save-topic').addEventListener('click', saveNewTopic);
  document.getElementById('btn-cancel-topic').addEventListener('click', () => closeModal('modal-add-topic'));
  document.getElementById('btn-close-add-modal').addEventListener('click', () => closeModal('modal-add-topic'));

  // Language modal close
  document.getElementById('btn-close-lang-modal').addEventListener('click', () => closeModal('modal-language'));

  // Overlay click to close modals
  document.getElementById('modal-add-topic').addEventListener('click', e => {
    if (e.target.id === 'modal-add-topic') closeModal('modal-add-topic');
  });
  document.getElementById('modal-language').addEventListener('click', e => {
    if (e.target.id === 'modal-language') closeModal('modal-language');
  });

  // Call screen controls
  document.getElementById('btn-end-call').addEventListener('click', endCall);
  document.getElementById('btn-mute').addEventListener('click', toggleMute);
  document.getElementById('btn-speaker').addEventListener('click', e => {
    const btn = document.getElementById('btn-speaker');
    const pressed = btn.getAttribute('aria-pressed') === 'true';
    btn.setAttribute('aria-pressed', String(!pressed));
    btn.classList.toggle('active', !pressed);
  });

  // Post-call buttons
  document.getElementById('btn-call-again').addEventListener('click', () => {
    if (state.topic) startCall(state.topic, state.isCustom);
  });
  document.getElementById('btn-back-home').addEventListener('click', () => {
    showScreen('home');
    renderHome();
  });

  // Enter key on topic cards (keyboard accessibility)
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && document.activeElement.classList.contains('topic-card')) {
      document.activeElement.click();
    }
  });

  // Prevent scroll during call
  document.getElementById('screen-call').addEventListener('touchmove', e => {
    e.preventDefault();
  }, { passive: false });
}
