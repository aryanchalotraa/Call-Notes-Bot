// Side panel UI: wires transcription, Claude and email together.
import { generateNotes, chat, transcriptToText } from "./claude.js";
import { micSupported, startMic, hasMicPermission, requestMicPermission } from "./transcription.js";
import { notesToPlainText, parseRecipients, openGmailCompose, openMailto, sendWithGmailApi } from "./email.js";

const $ = (id) => document.getElementById(id);
const state = { transcript: [], notes: null, chatHistory: [], mic: null, interim: "" };

// ---------- tabs ----------
function showTab(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((s) => s.classList.toggle("active", s.id === `tab-${name}`));
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
$("openOptions").addEventListener("click", () => chrome.runtime.openOptionsPage());

// ---------- storage ----------
async function load() {
  const s = await chrome.storage.local.get({ transcript: [], notes: null, chatHistory: [], captureMeet: false, defaultTo: "", engine: "local" });
  applyEngine(s.engine);
  state.transcript = s.transcript;
  state.notes = s.notes;
  state.chatHistory = s.chatHistory;
  $("meetToggle").checked = s.captureMeet;
  $("emailTo").value = s.defaultTo;
  renderTranscript();
  renderNotes();
  renderChat();
}
const saveTranscript = () => chrome.storage.local.set({ transcript: state.transcript });
const saveNotes = () => chrome.storage.local.set({ notes: state.notes });
const saveChat = () => chrome.storage.local.set({ chatHistory: state.chatHistory });

// "local" = no API key: the transcript is saved to a file and Claude Code makes
// the notes; "api" = the extension calls the Claude API itself.
function applyEngine(engine) {
  const local = engine !== "api";
  $("apiGen").hidden = local;
  $("localGen").hidden = !local;
  $("chatLocalNote").hidden = !local;
  $("chatForm").hidden = local;
  $("chatLog").hidden = local;
}

// Meet captions are written to storage by the background worker.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.engine) applyEngine(changes.engine.newValue);
  if (area === "local" && changes.transcript) {
    state.transcript = changes.transcript.newValue || [];
    renderTranscript();
  }
});

// ---------- transcript ----------
function renderTranscript() {
  const box = $("transcript");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren();
  if (!state.transcript.length && !state.interim) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Nothing yet. Start the mic, turn on Meet captions, or paste a transcript.";
    box.append(p);
  }
  for (const t of state.transcript) {
    const p = document.createElement("p");
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = (t.speaker || "Speaker") + ":";
    p.append(who, document.createTextNode(t.text));
    box.append(p);
  }
  if (state.interim) {
    const p = document.createElement("p");
    p.className = "interim";
    p.textContent = state.interim;
    box.append(p);
  }
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function addLine(text, speaker = "Me", source = "mic") {
  if (!text) return;
  state.transcript.push({ source, speaker, text, time: Date.now() });
  saveTranscript();
  renderTranscript();
}

$("micBtn").addEventListener("click", async () => {
  if (state.mic) {
    state.mic.stop();
    state.mic = null;
    $("micBtn").textContent = "● Start mic";
    $("recStatus").textContent = "Stopped.";
    return;
  }
  if (!micSupported()) {
    $("recStatus").textContent = "Speech recognition isn't available in this browser.";
    return;
  }
  if (!(await hasMicPermission())) {
    $("recStatus").textContent = "Allow the microphone in the tab that just opened, then press Start mic again.";
    requestMicPermission();
    return;
  }
  const { lang } = await chrome.storage.local.get({ lang: "en-US" });
  state.mic = startMic({
    lang,
    onFinal: (text) => addLine(text),
    onInterim: (text) => { state.interim = text; renderTranscript(); },
    onError: (code) => {
      state.mic = null;
      $("micBtn").textContent = "● Start mic";
      $("recStatus").textContent = `Mic stopped: ${code}.`;
      if (code === "not-allowed") requestMicPermission();
    },
  });
  $("micBtn").textContent = "■ Stop mic";
  $("recStatus").textContent = "Listening… (your microphone)";
});

$("meetToggle").addEventListener("change", (e) => {
  chrome.storage.local.set({ captureMeet: e.target.checked });
  $("recStatus").textContent = e.target.checked
    ? "Capturing Google Meet captions. Turn on captions (CC) in the Meet call."
    : "Meet captions off.";
});

$("pasteAdd").addEventListener("click", () => {
  const text = $("pasteBox").value.trim();
  if (!text) return;
  text.split(/\n+/).forEach((line) => {
    const m = line.match(/^\s*(?:\[[^\]]*\]\s*)?([^:]{1,40}):\s*(.+)$/);
    if (m) addLine(m[2].trim(), m[1].trim(), "paste");
    else addLine(line.trim(), "Speaker", "paste");
  });
  $("pasteBox").value = "";
});

$("clearBtn").addEventListener("click", () => {
  if (!confirm("Clear the whole transcript?")) return;
  state.transcript = [];
  saveTranscript();
  renderTranscript();
});

$("toNotes").addEventListener("click", () => {
  showTab("notes");
  if (state.transcript.length && !state.notes && !$("apiGen").hidden) $("genBtn").click();
});

// ---------- save / copy transcript (for Claude Code) ----------
function transcriptFileText() {
  return `Call transcript, saved ${new Date().toLocaleString()}

${transcriptToText(state.transcript)}
`;
}
$("saveTranscript").addEventListener("click", async () => {
  if (!state.transcript.length) { $("saveStatus").textContent = "The transcript is empty."; return; }
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const name = `CallNotesBot/transcript-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
  const url = URL.createObjectURL(new Blob([transcriptFileText()], { type: "text/plain" }));
  try {
    await chrome.downloads.download({ url, filename: name, saveAs: false, conflictAction: "uniquify" });
    $("saveStatus").textContent = `Saved to Downloads/${name}. Now tell Claude Code: “make notes from my last call”.`;
  } catch (err) {
    $("saveStatus").textContent = "⚠ " + err.message;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
});
$("copyTranscript").addEventListener("click", async () => {
  await navigator.clipboard.writeText(transcriptFileText());
  $("saveStatus").textContent = "Transcript copied. Paste it into Claude Code.";
});

// ---------- import notes made by Claude Code ----------
$("importBtn").addEventListener("click", () => {
  const raw = $("importBox").value;
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  try {
    if (start < 0 || end < start) throw new Error("no JSON found");
    const n = JSON.parse(raw.slice(start, end + 1));
    state.notes = {
      title: String(n.title || ""),
      summary: String(n.summary || ""),
      key_points: Array.isArray(n.key_points) ? n.key_points.map(String) : [],
      todos: (Array.isArray(n.todos) ? n.todos : []).map((t) => ({
        task: String(t.task || ""), owner: String(t.owner || ""), due: String(t.due || ""), done: !!t.done,
      })),
    };
    saveNotes();
    renderNotes();
    $("importBox").value = "";
    $("genStatus").textContent = `Imported: ${state.notes.todos.length} to-do(s).`;
  } catch (err) {
    $("genStatus").textContent = "⚠ Couldn't read that. Paste the whole JSON block Claude gave you (" + err.message + ").";
  }
});

// ---------- notes & to-dos ----------
function renderNotes() {
  const n = state.notes || { title: "", summary: "", key_points: [], todos: [] };
  $("noteTitle").value = n.title || "";
  $("noteSummary").value = n.summary || "";
  $("noteKeyPoints").value = (n.key_points || []).map((p) => `• ${p}`).join("\n");
  renderTodos();
}

function renderTodos() {
  const list = $("todoList");
  list.replaceChildren();
  (state.notes?.todos || []).forEach((t, i) => {
    const li = document.createElement("li");
    li.classList.toggle("done", !!t.done);
    const cb = Object.assign(document.createElement("input"), { type: "checkbox", checked: !!t.done });
    cb.addEventListener("change", () => { t.done = cb.checked; li.classList.toggle("done", t.done); saveNotes(); });
    const task = Object.assign(document.createElement("input"), { type: "text", value: t.task, className: "task" });
    task.addEventListener("input", () => { t.task = task.value; saveNotes(); });
    const del = Object.assign(document.createElement("button"), { textContent: "✕", className: "small", title: "Remove" });
    del.addEventListener("click", () => { state.notes.todos.splice(i, 1); saveNotes(); renderTodos(); });
    const meta = document.createElement("div");
    meta.className = "meta";
    const owner = Object.assign(document.createElement("input"), { type: "text", value: t.owner || "", placeholder: "owner" });
    owner.addEventListener("input", () => { t.owner = owner.value; saveNotes(); });
    const due = Object.assign(document.createElement("input"), { type: "text", value: t.due || "", placeholder: "due" });
    due.addEventListener("input", () => { t.due = due.value; saveNotes(); });
    meta.append(owner, due);
    li.append(cb, task, del, meta);
    list.append(li);
  });
}

function ensureNotes() {
  if (!state.notes) state.notes = { title: "", summary: "", key_points: [], todos: [] };
  return state.notes;
}
$("noteTitle").addEventListener("input", (e) => { ensureNotes().title = e.target.value; saveNotes(); });
$("noteSummary").addEventListener("input", (e) => { ensureNotes().summary = e.target.value; saveNotes(); });
$("noteKeyPoints").addEventListener("input", (e) => {
  ensureNotes().key_points = e.target.value.split("\n").map((l) => l.replace(/^\s*[•\-*]\s*/, "").trim()).filter(Boolean);
  saveNotes();
});
$("addTodo").addEventListener("click", () => {
  ensureNotes().todos.push({ task: "", owner: "", due: "", done: false });
  saveNotes();
  renderTodos();
  $("todoList").lastElementChild?.querySelector(".task")?.focus();
});

$("genBtn").addEventListener("click", async () => {
  if (!state.transcript.length) {
    $("genStatus").textContent = "The transcript is empty. Record or paste something first.";
    return;
  }
  $("genBtn").disabled = true;
  $("genStatus").textContent = "Claude is reading the call…";
  try {
    const notes = await generateNotes(state.transcript);
    notes.todos = (notes.todos || []).map((t) => ({ ...t, done: false }));
    state.notes = notes;
    saveNotes();
    renderNotes();
    $("genStatus").textContent = `Done: ${notes.todos.length} to-do(s) found.`;
  } catch (err) {
    $("genStatus").textContent = "⚠ " + err.message;
  } finally {
    $("genBtn").disabled = false;
  }
});

// ---------- email ----------
function emailParts() {
  const to = parseRecipients($("emailTo").value);
  if (!to.length) throw new Error("Enter at least one valid email address.");
  if (!state.notes) throw new Error("Generate notes first.");
  chrome.storage.local.set({ defaultTo: $("emailTo").value });
  const subject = `Call notes: ${state.notes.title || new Date().toLocaleDateString()}`;
  return { to, subject, body: notesToPlainText(state.notes) };
}
function emailAction(fn) {
  return async () => {
    $("emailStatus").textContent = "";
    try { await fn(); } catch (err) { $("emailStatus").textContent = "⚠ " + err.message; }
  };
}
$("sendGmailApi").addEventListener("click", emailAction(async () => {
  const { to, subject } = emailParts();
  $("sendGmailApi").disabled = true;
  $("emailStatus").textContent = "Sending…";
  try {
    await sendWithGmailApi(to, subject, state.notes);
    $("emailStatus").textContent = `✅ Sent to ${to.join(", ")}.`;
  } finally {
    $("sendGmailApi").disabled = false;
  }
}));
$("openGmail").addEventListener("click", emailAction(() => { const p = emailParts(); openGmailCompose(p.to, p.subject, p.body); }));
$("openMailto").addEventListener("click", emailAction(() => { const p = emailParts(); openMailto(p.to, p.subject, p.body); }));
$("copyEmail").addEventListener("click", emailAction(async () => {
  if (!state.notes) throw new Error("Generate notes first.");
  await navigator.clipboard.writeText(notesToPlainText(state.notes));
  $("emailStatus").textContent = "Copied to clipboard.";
}));

// ---------- chat ----------
function addBubble(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role === "user" ? "user" : "bot"}`;
  div.textContent = text;
  $("chatLog").append(div);
  $("chatLog").scrollTop = $("chatLog").scrollHeight;
  return div;
}
function renderChat() {
  $("chatLog").replaceChildren();
  if (!state.chatHistory.length) addBubble("assistant", "Hi! Ask me anything about the call, e.g. “Summarize the last 5 minutes” or “Draft a follow-up email.”");
  state.chatHistory.forEach((m) => addBubble(m.role, m.content));
}

$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("chatInput").value.trim();
  if (!text) return;
  $("chatInput").value = "";
  if (!state.chatHistory.length) $("chatLog").replaceChildren();
  state.chatHistory.push({ role: "user", content: text });
  addBubble("user", text);
  const bubble = addBubble("assistant", "…");
  let first = true;
  try {
    const reply = await chat(state.transcript, state.notes, state.chatHistory, (delta) => {
      if (first) { bubble.textContent = ""; first = false; }
      bubble.textContent += delta;
      $("chatLog").scrollTop = $("chatLog").scrollHeight;
    });
    state.chatHistory.push({ role: "assistant", content: reply });
    saveChat();
  } catch (err) {
    bubble.textContent = "⚠ " + err.message;
    state.chatHistory.pop(); // keep history valid (user/assistant alternating)
  }
});
$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); }
});

load();
