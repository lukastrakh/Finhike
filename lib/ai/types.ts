import type { AiModelTier, AiProvider } from "@/config/ai";

/** JSON Schema object (strict subset accepted by both providers). */
export type JsonSchema = Record<string, unknown>;

export type StructuredRequest = {
  /** Short name for logs and cache keys, e.g. "search-query". */
  feature: string;
  tier: AiModelTier;
  system: string;
  user: string;
  schemaName: string;
  /** Every property required, nullable via type unions, additionalProperties false. */
  schema: JsonSchema;
  maxOutputTokens: number;
  /** Reasoning models: less reasoning = faster. Providers without the setting ignore it. */
  /** "none" is OpenAI-only (no reasoning tokens); Anthropic ignores the field. */
  reasoningEffort?: "none" | "low" | "medium" | "high";
  /** Streams the output: called with the text so far (for progress). Providers may call it only once at the end. */
  onText?: (textSoFar: string) => void;
};

export type ProviderResult = {
  json: unknown;
  inputTokens?: number;
  outputTokens?: number;
};

export type ProviderAdapter = (req: StructuredRequest, model: string, apiKey: string) => Promise<ProviderResult>;

export type StructuredResult<T> = {
  data: T;
  provider: AiProvider;
  model: string;
};
