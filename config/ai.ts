/**
 * AI provider and model configuration (SPEC.md, "Palveluntarjoaja ja mallit").
 *
 * The provider is chosen with AI_PROVIDER. Model names live here, never in
 * calling code; AI_MODEL_FAST / AI_MODEL_SMART override them per environment.
 * Model names were checked against the providers' model lists on 2026-12-07.
 */
export const aiProviders = ["openai", "anthropic"] as const;
export type AiProvider = (typeof aiProviders)[number];

/** fast: search parsing, moderation, route descriptions. smart: gear list + meal plan. */
export type AiModelTier = "fast" | "smart";

export const defaultAiProvider: AiProvider = "openai";

export const aiModels: Record<AiProvider, Record<AiModelTier, string>> = {
  openai: {
    fast: "gpt-6-luna",
    smart: "gpt-6.2-sol",
  },
  anthropic: {
    fast: "claude-haiku-5-5",
    smart: "claude-sonnet-5-5",
  },
};

export const aiApiKeyEnv: Record<AiProvider, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

/**
 * Search query parsing is a small extraction task: without reasoning the fast
 * model answers in ~1.7 s instead of ~5 s (V09, target < 3 s; measured 2026-12-09).
 */
export const searchQueryReasoningEffort = "none" as const;
