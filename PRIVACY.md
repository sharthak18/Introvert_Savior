# Privacy Policy — Ease

**Last updated:** 2026-01-15
**Effective immediately.**

Ease is open-source software. You can verify every claim in this document
by reading the source code in this repository. There is no analytics
service, no telemetry SDK, no third-party tracking, and no backend.

## What Ease does NOT collect

- **No microphone recordings.** Audio is processed in your device's
  browser or WebView. It is never recorded, stored, transmitted, or
  uploaded. The microphone stream is destroyed as soon as a call ends.
- **No call transcripts.** What you say during a call stays on your
  device. Nothing is logged.
- **No usage analytics.** There are no events sent to any server.
- **No account.** No email, no name, no phone number, no profile.
- **No location.** The app does not request location permission.

## What Ease stores on your device

Everything is stored locally in your browser/WebView storage and never
leaves your device:

| Key | What it is |
| --- | --- |
| `ease_lang` | Your selected language |
| `ease_prefs` | Theme, motion, contrast preferences |
| `ease_audio_engine` | Which speech engine worked best for you |
| `ease_custom_topics` | Topics you wrote yourself |
| `ease_onboarded` | Whether you've seen the first-run screen |

You can erase all of it at any time:

1. Browser/PWA: site settings → clear data.
2. Android app: system settings → Ease → Storage → Clear data.

## Permissions

| Permission | Why | Can you opt out? |
| --- | --- | --- |
| Microphone (Android: `RECORD_AUDIO`) | Detect when you speak so the call pauses for you. | Yes — the app falls back to tap-to-interrupt. |
| Internet (browser only) | Load the app shell and Google Fonts. | The app works offline after first load. |

## When you use speech synthesis

Ease uses your device's built-in text-to-speech engine. The text of
each scripted line is sent to your **local** speech engine (e.g. Web
Speech API, Android TTS). It is **never** sent to Ease's servers,
because Ease has no servers.

## Children

Ease is not directed at children under 13. We do not knowingly collect
information from anyone — because we do not collect information from
anyone.

## Changes to this policy

If this policy changes, the change will be visible in this file's
git history and a new release will be tagged. You will not be asked
to consent again because there is nothing to consent to.

## Contact

Open an issue at `github.com/<your-org>/Introvert_Savior/issues`.