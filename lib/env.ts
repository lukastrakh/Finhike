import "server-only";

import { z } from "zod";

import { aiApiKeyEnv, aiProviders, defaultAiProvider } from "@/config/ai";

/**
 * Server-side environment, validated lazily so that builds without secrets
 * (e.g. CI) still succeed. Never log the returned values.
 */
const serverEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  ROUTING_DATABASE_URL: z.string().optional(),
  AI_PROVIDER: z.enum(aiProviders).default(defaultAiProvider),
  AI_MODEL_FAST: z.string().optional(),
  AI_MODEL_SMART: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  MML_API_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  // Treat empty strings as unset.
  const raw = Object.fromEntries(
    Object.entries(process.env).filter(([, v]) => v !== ""),
  );
  const parsed = serverEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${names}`);
  }
  const keyName = aiApiKeyEnv[parsed.data.AI_PROVIDER] as keyof ServerEnv;
  if (!parsed.data[keyName]) {
    throw new Error(
      `AI_PROVIDER=${parsed.data.AI_PROVIDER} requires ${keyName} to be set`,
    );
  }
  cached = parsed.data;
  return cached;
}
