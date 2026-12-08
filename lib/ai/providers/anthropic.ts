import "server-only";

import type { ProviderAdapter } from "@/lib/ai/types";

const ENDPOINT = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

type MessagesOutput = {
  content?: { type: string; name?: string; input?: unknown }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
};

/** Anthropic Messages API: structured output through one forced tool call (reasoningEffort is not used). */
export const anthropicAdapter: ProviderAdapter = async (req, model, apiKey) => {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": API_VERSION, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: req.maxOutputTokens,
      system: req.system,
      messages: [{ role: "user", content: req.user }],
      tools: [{ name: req.schemaName, description: "Return the result.", input_schema: req.schema }],
      tool_choice: { type: "tool", name: req.schemaName },
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as MessagesOutput;
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${body.error?.message ?? "request failed"}`);
  const tool = body.content?.find((c) => c.type === "tool_use" && c.name === req.schemaName);
  if (!tool) throw new Error("Anthropic: no tool output");
  // No streaming here: report the whole output once for progress callbacks.
  req.onText?.(JSON.stringify(tool.input));
  return { json: tool.input, inputTokens: body.usage?.input_tokens, outputTokens: body.usage?.output_tokens };
};
