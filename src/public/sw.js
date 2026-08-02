// ═══════════════════════════════════════════════════════════════
// sw.js — Service worker (offline-first)
//
// Cache strategy:
//   1. Static shell (HTML/CSS/JS/icons) — cache-first, refreshed on deploy.
//   2. Audio assets (Phase 3) — cache-first, lazy-loaded on demand.
//   3. External fonts / APIs — network-first with fallback to cache.
//
// Versioning: bump CACHE_NAME on every deploy so old caches are evicted.
// ═══════════════════════════════════════════════════════════════

const CACHE_VERSION = 'v5';
const SHELL_CACHE = `ease-shell-${CACHE_VERSION}`;
const AUDIO_CACHE = `ease-audio-${CACHE_VERSION}`;
const FONT_CACHE  = `ease-fonts-${CACHE_VERSION}`;

// SW lives at /public/sw.js — paths are relative to that location.
const SHELL_ASSETS = [
  '../',
  '../index.html',
  './manifest.webmanifest',
  '../style/tokens.css',
  '../style/base.css',
  '../style/screens.css',
  '../style/motion.css',
  '../scripts/main.js',
  '../scripts/state.js',
  '../scripts/storage.js',
  '../scripts/router.js',
  '../scripts/i18n.js',
  '../scripts/call/flow.js',
  '../scripts/ui/home.js',
  '../scripts/ui/call.js',
  '../scripts/audio/engine.js',
  '../scripts/audio/vad.js',
  '../scripts/audio/spotted.js',
  '../data/topics.js',
  '../icon.svg',
  '../icon-192.png',
  '../icon-512.png',
];

const FONT_ASSETS = [
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap',
  'https://fonts.gstatic.com/s/inter/v18/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMa1ZL7.woff2',
];

// ── Install: cache shell assets ────────────────────────────

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL_ASSETS.map(p => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: drop old caches ──────────────────────────────

self.addEventListener('activate', event => {
  const keep = new Set([SHELL_CACHE, AUDIO_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ── Fetch routing ──────────────────────────────────────────

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Same-origin (app shell + audio)
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/audio/') || url.pathname.endsWith('.mp3') ||
        url.pathname.endsWith('.ogg') || url.pathname.endsWith('.webm')) {
      event.respondWith(audioCacheFirst(req));
    } else {
      event.respondWith(shellCacheFirst(req));
    }
    return;
  }

  // Fonts / external
  if (url.hostname.includes('fonts.googleapis.com') ||
      url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(networkFirstWithCache(req, FONT_CACHE));
    return;
  }

  // Everything else: try network, fall back to cache.
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});

async function shellCacheFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(req);
  if (cached) {
    // Refresh in background
    fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
    }).catch(() => {});
    return cached;
  }
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return cached || new Response('', { status: 503 });
  }
}

async function audioCacheFirst(req) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return cached || new Response('', { status: 503 });
  }
}

async function networkFirstWithCache(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(req)) || new Response('', { status: 503 });
  }
}