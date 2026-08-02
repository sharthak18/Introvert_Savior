# Architecture

## Design principles

1. **No backend.** Everything runs on the device. This eliminates an
   entire class of privacy, latency, and cost problems.
2. **No bundler.** ES modules + HTTP/2. The codebase stays inspectable.
3. **Graceful degradation.** No mic? Tap-to-interrupt. No TTS?
   Text-mode. No JS? Show a static fallback message.
4. **Calm > clever.** Animations respect `prefers-reduced-motion`.
   Colors respect `prefers-contrast`. Nothing flashes.

## Module map

```
src/
├── index.html                  # Single HTML shell, all screens
├── public/
│   ├── sw.js                   # Service worker (offline-first)
│   └── manifest.webmanifest    # PWA manifest
├── style/
│   ├── tokens.css              # Design tokens (colors, spacing, type)
│   ├── base.css                # Reset + accessibility + new components
│   ├── screens.css             # Screen layouts (was monolithic style.css)
│   └── motion.css              # Animation policies
└── scripts/
    ├── main.js                 # Bootstrap
    ├── state.js                # Pub/sub store (single source of truth)
    ├── storage.js              # localStorage wrappers
    ├── router.js               # Screen/modal navigation
    ├── i18n.js                 # Language loading + DOM walk
    ├── data/
    │   └── topics.js           # Topic catalogue (wraps legacy)
    ├── audio/
    │   ├── engine.js           # 3-strategy playback (cached/TTS/silent)
    │   ├── vad.js              # Voice activity detection
    │   └── spotted.js          # Cue-phrase spotting (v1: silence only)
    ├── call/
    │   └── flow.js             # Dialogue state machine
    └── ui/
        ├── home.js             # Home screen + modals
        └── call.js             # Call screen wiring
```

## Data flow

```
                    ┌──────────────┐
                    │   storage.js │
                    └──────┬───────┘
                           │ persisted prefs
                           ▼
                    ┌──────────────┐         ┌──────────────┐
                    │   state.js   │ ◄────── │  router.js   │
                    │  (pub/sub)   │         │              │
                    └──┬───┬───┬───┘         └──────────────┘
                       │   │   │
        ┌──────────────┘   │   └──────────────┐
        ▼                  ▼                  ▼
 ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
 │ call/flow.js│   │  ui/home.js │   │  ui/call.js │
 └──────┬──────┘   └─────────────┘   └─────────────┘
        │
        ├──── audio/engine.js  (speak)
        ├──── audio/vad.js     (listen)
        └──── audio/spotted.js (interpret)
```

All side effects go through `state.js`. UI modules subscribe; never
read state directly without re-rendering on change.

## The dialogue loop (heart of the product)

```
IDLE → RINGING → CONNECTING → SPEAKING ──┐
                          ▲              │
                          │   user speaks│
                          │              ▼
                          └── LISTENING ←── HOOKS_SILENCE
                                          (did they speak?)
                                              │
                                              ▼
                                            ENDED
```

`call/flow.js` owns this. It coordinates three subsystems:

1. **Audio engine** (`audio/engine.js`) — playback with hard <80ms
   interrupt latency via short fade-out.
2. **VAD** (`audio/vad.js`) — calibrates to room noise, then signals
   speech/silence transitions.
3. **Cue spotter** (`audio/spotted.js`) — bridges VAD transitions
   to "did the user just speak?" events.

## Audio engine strategies

| Strategy | When | Trade-off |
| --- | --- | --- |
| `cached` | Pre-generated MP3/OGG (Phase 3) | Best quality, biggest bundle |
| `tts` | Web Speech / Android TTS | Zero bandwidth, voice varies by OS |
| `silent` | No TTS available | Falls back to text-mode with timing |

The engine picks at runtime based on what the device supports and what
the user has selected in settings.

## Privacy stance

- `RECORD_AUDIO` is requested **only** at call start, **only** on user
  gesture, with an in-app explanation first.
- Audio analysis happens in a Web Audio AnalyserNode; the stream is
  closed as soon as the call ends.
- No audio is persisted. No call history. No transcripts.

See `PRIVACY.md` for the full statement.

## Build pipeline

```
src/ ──► scripts/build-www.js ──► www/ ──► npx serve ──► PWA
                                   │
                                   └──► npx cap sync ──► Android APK
```

No transpilation, no bundling. ES modules are loaded natively. Cache
invalidation is handled by versioned caches in `sw.js` (bump
`CACHE_VERSION` on every release).

## Adding a new topic

1. Add an entry in `src/scripts/data/topics.js` (or the legacy
   `conversations.js` until Phase 3).
2. Provide at least the `light` depth variant.
3. Each script line is an array of phrases; the engine picks one
   randomly per cycle so it never sounds the same twice in a row.
4. Test by selecting the topic from the home grid and starting a call.

## Adding a new language

1. Add an entry to `LANGUAGES` in `conversations.js`.
2. Provide an icon flag and a `dir` (`ltr` or `rtl`).
3. Translate every string in `src/index.html` `data-i18n` keys.
4. (Optional) Add a `TOPICS_<code>` block with localised scripts.
5. Test by selecting the language at first-run and verifying all
   screens render correctly.