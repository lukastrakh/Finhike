import "server-only";

import type { z } from "zod";

import { aiModels, type AiProvider } from "@/config/ai";
import { anthropicAdapter } from "@/lib/ai/providers/anthropic";
import { openaiAdapter } from "@/lib/ai/providers/openai";
import type { ProviderAdapter, StructuredRequest, StructuredResult } from "@/lib/ai/types";
import { getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Provider-neutral AI entry point (SPEC "Palveluntarjoaja ja mallit"). The
 * provider comes from AI_PROVIDER, the model from config/ai.ts (or
 * AI_MODEL_FAST / AI_MODEL_SMART). Output is validated with the caller's Zod
 * schema whatever the provider. Every call is logged to ai_calls.
 */

const adapters: Record<AiProvider, ProviderAdapter> = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
};

export function currentModel(tier: StructuredRequest["tier"]): { provider: AiProvider; model: string } {
  const env = getServerEnv();
  const provider = env.AI_PROVIDER;
  const override = tier === "fast" ? env.AI_MODEL_FAST : env.AI_MODEL_SMART;
  return { provider, model: override ?? aiModels[provider][tier] };
}

async function logCall(row: {
  feature: string;
  provider: string;
  model: string;
  input_tokens?: number;
  output_tokens?: number;
  ok: boolean;
  duration_ms: number;
}) {
  try {
    await createSupabaseAdminClient().from("ai_calls").insert(row);
  } catch {
    // Cost logging must never break the feature itself.
  }
}

export async function generateStructured<S extends z.ZodType>(
  req: StructuredRequest,
  schema: S,
): Promise<StructuredResult<z.infer<S>>> {
  const env = getServerEnv();
  const { provider, model } = currentModel(req.tier);
  const apiKey = provider === "openai" ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error(`No API key for ${provider}`);
  const started = Date.now();
  try {
    const out = await adapters[provider](req, model, apiKey);
    const data = schema.parse(out.json);
    await logCall({
      feature: req.feature,
      provider,
      model,
      input_tokens: out.inputTokens,
      output_tokens: out.outputTokens,
      ok: true,
      duration_ms: Date.now() - started,
    });
    return { data, provider, model };
  } catch (err) {
    await logCall({ feature: req.feature, provider, model, ok: false, duration_ms: Date.now() - started });
    throw err;
  }
}
