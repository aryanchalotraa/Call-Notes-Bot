# Call Notes Bot (Chrome extension)

A chatbot that sits in Chrome's side panel during your calls. It:

1. **Transcribes the call**. It listens to your microphone (Chrome's built-in speech recognition) and/or reads **Google Meet's live captions**. You can also paste a transcript from Zoom, Teams, etc.
2. **Writes notes and a to-do list** with Claude: a title, a summary, key points and decisions, and action items with an owner and due date. Everything is editable, and to-dos can be checked off.
3. **Emails them**: send directly through the Gmail API, open a pre-filled Gmail compose window, open your mail app, or copy to the clipboard.
4. **Answers questions in chat** about the call, e.g. "What did Priya commit to?" or "Draft a follow-up email".

## Two ways to make the notes

| Mode | Needs | How it works |
|---|---|---|
| **Claude Code (default, no API key)** | Claude Code on your computer | Click **💾 Save transcript for Claude** to save the transcript to `Downloads/CallNotesBot/`. In Claude Code, opened in this folder, say *"make notes from my last call"*. Claude writes the notes and to-dos and gives you a JSON block: paste it into **Import notes** in the extension, then email it. |
| **API key** | An Anthropic API key | Choose it in ⚙ Settings. Notes are generated in one click, and the Chat tab works inside the extension. |

## Install

```bash
npm install
npm run build        # bundles src/ into extension/dist/
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Click the extension icon to open the side panel. No-key mode is the default. To use an API key instead, click ⚙ and paste it.

After you change code in `src/`, run `npm run build` again and click ↻ on the extension card. `npm run watch` rebuilds automatically.

## Using it

| Step | What to do |
|---|---|
| Record | **Start mic** (the first time, a tab opens to grant mic permission). On Google Meet, tick **Google Meet captions** and turn on **CC** in the call. |
| Notes | **Make notes →** / **Generate notes & to-dos**. Edit anything you like. |
| Email | Enter recipients and choose **Send now**, **Open in Gmail**, **Open mail app**, or **Copy**. |
| Chat | Ask anything about the call. |

The transcript, notes and chat are saved locally until you click **Clear transcript**.

### Which audio is captured?
- **Mic mode** hears what your microphone hears: your voice, and the other people too if you're on speakers (not headphones).
- **Google Meet captions** capture every speaker, with names, at whatever accuracy Meet's captions have.
- For other apps, export or paste their transcript.

## Optional: one-click "Send now" with the Gmail API

The **Open in Gmail** button works without any setup. To send without opening a compose window:

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Configure the OAuth consent screen and add yourself as a test user.
3. Create an **OAuth client ID** of type **Chrome Extension**, using the extension ID shown in `chrome://extensions`.
4. Put the client ID in `extension/manifest.json` → `oauth2.client_id`, then reload the extension.

The first **Send now** asks you to sign in with Google and allow the `gmail.send` permission.

## Privacy

- Your Anthropic API key is stored in `chrome.storage.local` on this machine only, and is sent only to `api.anthropic.com`.
- Transcripts go to Anthropic only when you generate notes or chat.
- Let people on the call know you're transcribing it. In some places that's legally required.

## Project layout

```
extension/          ← the folder you load in Chrome
  manifest.json     MV3 manifest
  background.js     opens the side panel, stores Meet captions
  meet-captions.js  content script that reads Google Meet captions
  sidepanel.html/css
  options.html/js   settings (API key, model, language, recipients)
  permission.html/js one-time microphone permission page
  dist/             built bundle (generated, git-ignored)
src/                ← bundled into extension/dist/sidepanel.js
  sidepanel.js      UI logic
  claude.js         Claude API calls (notes JSON + chat streaming)
  transcription.js  Web Speech API mic transcription
  email.js          email formatting, Gmail compose, mailto, Gmail API
scripts/make-icons.mjs  regenerates the icons
```

Default model: **Claude Opus 5.5** (`claude-opus-5-5`), which you can change in Settings.
