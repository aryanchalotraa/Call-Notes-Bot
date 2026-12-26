# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is
A Manifest V3 Chrome extension ("Call Notes Bot"): a side-panel chatbot that transcribes calls, uses the Claude API to produce notes and a to-do list, and emails the result. There is no backend: everything runs in the extension.

## Commands
- `npm install`: install deps (`@anthropic-ai/sdk`, `esbuild`)
- `npm run build`: bundle `src/sidepanel.js` into `extension/dist/sidepanel.js` (minified IIFE). **Run after every change in `src/`.**
- `npm run watch`: rebuild on change
- `npm run icons`: regenerate `extension/icons/*.png`
- `npm run zip`: build and zip `extension/` for the Chrome Web Store

There are no automated tests. To check a change, load `extension/` unpacked in `chrome://extensions`, reload it, and exercise the side panel.

## Architecture
- `extension/` is the loadable extension. Plain JS files there (`background.js`, `meet-captions.js`, `options.js`, `permission.js`) are **not** bundled: they must stay dependency-free and use no `import`.
- `src/` holds ES modules bundled by esbuild into the side panel script:
  - `claude.js`: the only place that calls Claude. It uses `client.beta.messages.stream` with server-side refusal fallbacks (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). Notes use structured outputs (`output_config.format` json_schema, `NOTES_SCHEMA`); chat streams text with `effort: "low"`.
  - `transcription.js`: Web Speech API (`webkitSpeechRecognition`). Side panels can't show the mic permission prompt, so `permission.html` is opened in a tab to grant it once.
  - `email.js`: plain-text/HTML formatting, Gmail compose URL, `mailto:`, and direct send via the Gmail API (`chrome.identity.getAuthToken` + `users.messages.send`).
  - `sidepanel.js`: UI wiring and state.
- **State** lives in `chrome.storage.local`: `transcript` (array of `{source, speaker, text, time}`), `notes` (`{title, summary, key_points[], todos[{task, owner, due, done}]}`), `chatHistory`, plus settings `apiKey`, `model`, `lang`, `defaultTo`, `captureMeet`.
- **Google Meet captions**: `meet-captions.js` polls Meet's caption DOM and sends `meet-caption` messages, and `background.js` appends them to `transcript`. Meet's class names change often: if captions stop arriving, update the selectors in `findCaptionRegion()` / `readCaptions()`.

## Conventions
- Default model: `claude-opus-5-5`. Don't hardcode other models outside the options list in `options.html`.
- Opus 5.5 has no `thinking: disabled`, no `budget_tokens`, no forced `tool_choice`, and no assistant prefill. Control depth with `output_config.effort`.
- Always check `stop_reason` (`refusal`, `max_tokens`) before reading content; see `checkStop()`.
- The API key is user-supplied and stored locally; `dangerouslyAllowBrowser: true` is intentional. Never commit keys or a real OAuth client ID.
- Build DOM with `textContent`/`createElement`, not `innerHTML` with untrusted text (transcripts and model output are untrusted).
- `extension/dist/` is generated and git-ignored.
