import { appConfigSchema, defaultAppConfig, type AppConfig } from "@/config/app-config";

type PlainObject = Record<string, unknown>;

function isPlainObject(v: unknown): v is PlainObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return (override === undefined ? base : override) as T;
  }
  const out: PlainObject = { ...base };
  for (const [k, v] of Object.entries(override)) {
    out[k] = k in out ? deepMerge(out[k], v) : v;
  }
  return out as T;
}

/**
 * Defaults from config/app-config.ts merged with `app_config` rows (one row
 * per top-level section). Invalid overrides fail loudly instead of silently
 * changing behaviour.
 */
export function mergeAppConfig(rows: { key: string; value: unknown }[]): AppConfig {
  let merged: AppConfig = defaultAppConfig;
  for (const row of rows) {
    if (row.key in defaultAppConfig) {
      merged = { ...merged, [row.key]: deepMerge(merged[row.key as keyof AppConfig], row.value) };
    }
  }
  return appConfigSchema.parse(merged);
}
