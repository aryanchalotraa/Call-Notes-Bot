// Content script for meet.google.com.
// Reads the live captions Meet shows on screen (turn on "CC" in the call) and
// sends each finished-ish line to the background worker.
//
// Meet's DOM changes often, so this looks for the captions region by its ARIA
// label and falls back to a few known class names. If captions stop arriving
// after a Meet update, adjust findCaptionRegion().

(() => {
  let lastSent = "";

  function findCaptionRegion() {
    return (
      document.querySelector('[role="region"][aria-label*="aption" i]') ||
      document.querySelector(".a4cQT") ||
      document.querySelector('[jsname="dsyhDe"]')
    );
  }

  function readCaptions(region) {
    // Each caption block holds a speaker name and the spoken text.
    const blocks = region.querySelectorAll(".nMcdL, .TBMuR, [class*='caption']");
    const lines = [];
    blocks.forEach((b) => {
      const speaker = (b.querySelector(".KcIKyf, .zs7s8d, .NWpY1d")?.innerText || "Speaker").trim();
      const text = (b.querySelector(".bh44bd, .iTTPOb, .ygicle")?.innerText || "").trim();
      if (text) lines.push({ speaker, text });
    });
    if (!lines.length) {
      const text = region.innerText.trim();
      if (text) lines.push({ speaker: "Speaker", text });
    }
    return lines;
  }

  function tick() {
    const region = findCaptionRegion();
    if (!region) return;
    const lines = readCaptions(region);
    const latest = lines[lines.length - 1];
    if (!latest) return;
    const key = latest.speaker + "|" + latest.text;
    if (key === lastSent) return;
    lastSent = key;
    try {
      chrome.runtime.sendMessage({ type: "meet-caption", ...latest });
    } catch {
      // Extension reloaded: stop quietly.
    }
  }

  setInterval(tick, 1500);
})();
