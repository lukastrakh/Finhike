import "server-only";

import type { ProviderAdapter } from "@/lib/ai/types";

const ENDPOINT = "https://api.openai.com/v1/responses";

type ResponsesOutput = {
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string } | null;
};

/** OpenAI Responses API with Structured Outputs (strict JSON schema). */
export const openaiAdapter: ProviderAdapter = async (req, model, apiKey) => {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
      max_output_tokens: req.maxOutputTokens,
      text: { format: { type: "json_schema", name: req.schemaName, schema: req.schema, strict: true } },
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as ResponsesOutput;
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${body.error?.message ?? "request failed"}`);
  const text = body.output
    ?.flatMap((o) => (o.type === "message" ? (o.content ?? []) : []))
    .find((c) => c.type === "output_text")?.text;
  if (!text) throw new Error("OpenAI: no output text");
  return { json: JSON.parse(text), inputTokens: body.usage?.input_tokens, outputTokens: body.usage?.output_tokens };
};
