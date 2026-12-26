// All calls to Claude go through this file.
import Anthropic from "@anthropic-ai/sdk";

export const DEFAULT_MODEL = "claude-opus-5-5";

// Server-side fallback: if a request is declined by a safety classifier, the
// API re-runs it on a suitable fallback model inside the same call.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

async function getSettings() {
  return chrome.storage.local.get({ apiKey: "", model: DEFAULT_MODEL });
}

async function makeClient() {
  const { apiKey, model } = await getSettings();
  if (!apiKey) throw new Error("Add your Anthropic API key in Settings (⚙) first.");
  // The key lives only in this browser's extension storage and is sent only to
  // api.anthropic.com. dangerouslyAllowBrowser is required for client-side use.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  return { client, model };
}

export function transcriptToText(transcript) {
  return transcript
    .map((t) => `[${new Date(t.time).toLocaleTimeString()}] ${t.speaker || "Speaker"}: ${t.text}`)
    .join("\n");
}

function checkStop(message) {
  if (message.stop_reason === "refusal") {
    throw new Error("Claude declined this request" + (message.stop_details?.explanation ? `: ${message.stop_details.explanation}` : "."));
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("The response was cut off (max tokens reached). Try a shorter transcript.");
  }
}

const NOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "summary", "key_points", "todos"],
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    key_points: { type: "array", items: { type: "string" } },
    todos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["task", "owner", "due"],
        properties: {
          task: { type: "string" },
          owner: { type: "string" },
          due: { type: "string" },
        },
      },
    },
  },
};

const NOTES_SYSTEM = `You turn call transcripts into clear meeting notes.
- title: a short descriptive title for the call.
- summary: 3-5 sentences covering the purpose and outcome.
- key_points: the important points and decisions, one per item, concise.
- todos: every action item or commitment. "owner" is the person responsible (empty string if unclear). "due" is the deadline as said in the call (empty string if none).
Only include what is supported by the transcript; do not invent names, dates or tasks. Transcripts come from speech recognition and may contain errors: fix obvious mis-hearings but keep meaning.`;

/** Generate structured notes + to-dos from the transcript. */
export async function generateNotes(transcript) {
  const { client, model } = await makeClient();
  const stream = client.beta.messages.stream({
    model,
    max_tokens: 32000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: NOTES_SCHEMA } },
    system: NOTES_SYSTEM,
    messages: [{ role: "user", content: `<transcript>\n${transcriptToText(transcript)}\n</transcript>` }],
  });
  const message = await stream.finalMessage();
  checkStop(message);
  const text = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

/**
 * Chat about the call. `history` is [{role, content}] of prior turns (plain text).
 * Calls onText with each streamed chunk; resolves with the full reply.
 */
export async function chat(transcript, notes, history, onText) {
  const { client, model } = await makeClient();
  const system = `You are a helpful assistant answering questions about a call.
Answer from the transcript and notes below. If the answer isn't there, say so. Be concise.

<transcript>
${transcriptToText(transcript) || "(no transcript yet)"}
</transcript>

<notes>
${notes ? JSON.stringify(notes, null, 2) : "(no notes generated yet)"}
</notes>`;
  const stream = client.beta.messages.stream({
    model,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low" },
    system,
    messages: history,
  });
  stream.on("text", (delta) => onText(delta));
  const message = await stream.finalMessage();
  checkStop(message);
  return message.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}
