// Building and sending the notes email.

export function notesToPlainText(notes) {
  const lines = [];
  lines.push(notes.title || "Call notes", "");
  if (notes.summary) lines.push("SUMMARY", notes.summary, "");
  if (notes.key_points?.length) {
    lines.push("KEY POINTS");
    notes.key_points.forEach((p) => lines.push(`• ${p}`));
    lines.push("");
  }
  if (notes.todos?.length) {
    lines.push("TO-DO LIST");
    notes.todos.forEach((t) => {
      const meta = [t.owner && `owner: ${t.owner}`, t.due && `due: ${t.due}`].filter(Boolean).join(", ");
      lines.push(`[${t.done ? "x" : " "}] ${t.task}${meta ? ` (${meta})` : ""}`);
    });
    lines.push("");
  }
  lines.push("— Sent from Call Notes Bot");
  return lines.join("\n");
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function notesToHtml(notes) {
  const todos = (notes.todos || [])
    .map((t) => {
      const meta = [t.owner && `<b>${esc(t.owner)}</b>`, t.due && `due ${esc(t.due)}`].filter(Boolean).join(" · ");
      return `<li>${t.done ? "☑" : "☐"} ${esc(t.task)}${meta ? ` <span style="color:#78716c">— ${meta}</span>` : ""}</li>`;
    })
    .join("");
  const points = (notes.key_points || []).map((p) => `<li>${esc(p)}</li>`).join("");
  return `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5">
<h2 style="margin:0 0 8px">${esc(notes.title || "Call notes")}</h2>
${notes.summary ? `<h3>Summary</h3><p>${esc(notes.summary)}</p>` : ""}
${points ? `<h3>Key points</h3><ul>${points}</ul>` : ""}
${todos ? `<h3>To-do list</h3><ul style="list-style:none;padding-left:0">${todos}</ul>` : ""}
<p style="color:#78716c;font-size:12px">Sent from Call Notes Bot</p></div>`;
}

export function parseRecipients(str) {
  return str.split(/[,;\s]+/).map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
}

/** Opens Gmail's compose window, pre-filled. */
export function openGmailCompose(to, subject, body) {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("view", "cm");
  url.searchParams.set("fs", "1");
  url.searchParams.set("to", to.join(","));
  url.searchParams.set("su", subject);
  url.searchParams.set("body", body);
  chrome.tabs.create({ url: url.toString() });
}

/** Opens the system's default mail app. Long bodies may be cut off by some apps. */
export function openMailto(to, subject, body) {
  const url = `mailto:${to.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  chrome.tabs.create({ url });
}

// ---- Gmail API (direct send) ----

function b64utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
const b64url = (str) => b64utf8(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function buildMime(to, subject, text, html) {
  const boundary = "cnb_" + Math.random().toString(36).slice(2);
  return [
    `To: ${to.join(", ")}`,
    `Subject: =?UTF-8?B?${b64utf8(subject)}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64utf8(text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64utf8(html),
    `--${boundary}--`,
  ].join("\r\n");
}

function getAuthToken() {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, (token) => {
      if (chrome.runtime.lastError || !token) {
        reject(new Error(chrome.runtime.lastError?.message || "Could not sign in to Google."));
      } else resolve(token);
    });
  });
}

/** Sends the email from the signed-in Google account using the Gmail API. */
export async function sendWithGmailApi(to, subject, notes) {
  const manifest = chrome.runtime.getManifest();
  if (!manifest.oauth2?.client_id || manifest.oauth2.client_id.startsWith("YOUR_")) {
    throw new Error("Gmail API isn't set up yet: add your OAuth client ID to manifest.json (see README). Use “Open in Gmail” meanwhile.");
  }
  const token = await getAuthToken();
  const raw = b64url(buildMime(to, subject, notesToPlainText(notes), notesToHtml(notes)));
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (res.status === 401) {
    // Token expired or revoked: drop it so the next click signs in again.
    await new Promise((r) => chrome.identity.removeCachedAuthToken({ token }, r));
    throw new Error("Google sign-in expired. Click Send again.");
  }
  if (!res.ok) throw new Error(`Gmail API error ${res.status}: ${await res.text()}`);
  return res.json();
}
