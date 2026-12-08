import "server-only";

import type { ProviderAdapter, StructuredRequest } from "@/lib/ai/types";

const ENDPOINT = "https://api.openai.com/v1/responses";

type Usage = { input_tokens?: number; output_tokens?: number };
type ResponsesOutput = {
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: Usage;
  error?: { message?: string } | null;
};

function body(req: StructuredRequest, model: string, stream: boolean) {
  return JSON.stringify({
    model,
    input: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
    max_output_tokens: req.maxOutputTokens,
    ...(req.reasoningEffort ? { reasoning: { effort: req.reasoningEffort } } : {}),
    text: { format: { type: "json_schema", name: req.schemaName, schema: req.schema, strict: true } },
    ...(stream ? { stream: true } : {}),
  });
}

/** Server-sent events of a streamed response → final text and usage. */
async function readStream(res: Response, onText: (text: string) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let text = "";
  let usage: Usage | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const event = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = event
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (!data || data === "[DONE]") continue;
      const e = JSON.parse(data) as { type: string; delta?: string; response?: ResponsesOutput; message?: string };
      if (e.type === "response.output_text.delta" && e.delta) {
        text += e.delta;
        onText(text);
      } else if (e.type === "response.completed") {
        usage = e.response?.usage;
      } else if (e.type === "response.failed" || e.type === "response.incomplete" || e.type === "error") {
        throw new Error(`OpenAI stream: ${e.response?.error?.message ?? e.message ?? e.type}`);
      }
    }
  }
  return { text, usage };
}

/** OpenAI Responses API with Structured Outputs (strict JSON schema); streamed when onText is given. */
export const openaiAdapter: ProviderAdapter = async (req, model, apiKey) => {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: body(req, model, Boolean(req.onText)),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as ResponsesOutput;
    throw new Error(`OpenAI ${res.status}: ${err.error?.message ?? "request failed"}`);
  }
  if (req.onText) {
    const { text, usage } = await readStream(res, req.onText);
    if (!text) throw new Error("OpenAI: no output text");
    return { json: JSON.parse(text), inputTokens: usage?.input_tokens, outputTokens: usage?.output_tokens };
  }
  const out = (await res.json().catch(() => ({}))) as ResponsesOutput;
  const text = out.output
    ?.flatMap((o) => (o.type === "message" ? (o.content ?? []) : []))
    .find((c) => c.type === "output_text")?.text;
  if (!text) throw new Error("OpenAI: no output text");
  return { json: JSON.parse(text), inputTokens: out.usage?.input_tokens, outputTokens: out.usage?.output_tokens };
};
