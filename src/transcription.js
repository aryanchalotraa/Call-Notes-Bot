// Microphone transcription with Chrome's built-in Web Speech API.
// It hears what your microphone hears: your voice, plus the other side if you
// are on speakers. For the other participants on Google Meet, use the Meet
// captions toggle (meet-captions.js), which reads Meet's own captions.

const SR = self.SpeechRecognition || self.webkitSpeechRecognition;

export function micSupported() {
  return Boolean(SR);
}

/** Opens a tab that asks for mic permission (side panels can't show the prompt). */
export function requestMicPermission() {
  chrome.tabs.create({ url: chrome.runtime.getURL("permission.html") });
}

export async function hasMicPermission() {
  try {
    const status = await navigator.permissions.query({ name: "microphone" });
    return status.state === "granted";
  } catch {
    return false;
  }
}

/**
 * Start listening. Callbacks:
 *   onFinal(text)   - a finished phrase
 *   onInterim(text) - the phrase being spoken right now
 *   onError(code)
 * Returns { stop() }.
 */
export function startMic({ lang = "en-US", onFinal, onInterim, onError }) {
  const rec = new SR();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = lang;
  let active = true;

  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) onFinal(r[0].transcript.trim());
      else interim += r[0].transcript;
    }
    onInterim(interim.trim());
  };
  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return; // harmless
    active = false;
    onError(e.error);
  };
  // Chrome ends recognition after silence or ~1 minute: restart while active.
  rec.onend = () => {
    if (active) {
      try { rec.start(); } catch { /* already started */ }
    }
  };
  rec.start();

  return {
    stop() {
      active = false;
      rec.stop();
      onInterim("");
    },
  };
}
