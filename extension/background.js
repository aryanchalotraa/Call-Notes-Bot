// Service worker: opens the side panel and buffers Google Meet captions.

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

// Captions arrive from meet-captions.js. We append them to the live transcript
// in storage so the side panel picks them up even if it was closed.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "meet-caption") return;
  chrome.storage.local.get({ captureMeet: false, transcript: [] }, (s) => {
    if (!s.captureMeet) return;
    const transcript = s.transcript;
    const last = transcript[transcript.length - 1];
    // Meet rewrites the current caption line as the speaker talks: replace it
    // instead of appending a near-duplicate.
    if (last && last.source === "meet" && last.speaker === msg.speaker && msg.text.startsWith(last.text.slice(0, 20))) {
      last.text = msg.text;
      last.time = Date.now();
    } else {
      transcript.push({ source: "meet", speaker: msg.speaker, text: msg.text, time: Date.now() });
    }
    chrome.storage.local.set({ transcript });
  });
});
