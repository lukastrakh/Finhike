import "server-only";

import { createHash } from "node:crypto";

import { searchQueryReasoningEffort } from "@/config/ai";
import type { AppConfig } from "@/config/app-config";
import { currentModel, generateStructured } from "@/lib/ai";
import {
  searchQuerySchema,
  searchQuerySystem,
  searchQueryVersion,
  searchQueryZod,
  type SearchQueryResult,
} from "@/lib/ai/prompts/search-query";
import { ipKey } from "@/lib/request-ip";
import type { Nights, SearchFilters } from "@/lib/search/filters";
import { geocode } from "@/lib/search/geocode";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const FEATURE = "search-query";
/** Output is a small JSON object; this is a generous cap. */
const MAX_OUTPUT_TOKENS = 600;

export type ParseResult =
  | { status: "ok"; filters: SearchFilters; needsLocation: boolean }
  | { status: "not_trip" }
  | { status: "rate_limited" };

/**
 * Free text → filters (SPEC "Tekoälyhaku"). Same text within
 * aiCache.searchHours comes from ai_cache (key includes provider and model);
 * only real AI calls count against rateLimits.aiSearchPerDayAnonymous.
 */
export async function parseQuery(text: string, headers: Headers, config: AppConfig): Promise<ParseResult> {
  const q = text.trim().slice(0, config.search.queryMaxChars);
  const { provider, model } = currentModel("fast");
  const key = createHash("sha256")
    .update(JSON.stringify([FEATURE, searchQueryVersion, provider, model, q.toLowerCase().replace(/\s+/g, " ")]))
    .digest("hex");
  const supabase = createSupabaseAdminClient();

  let result: SearchQueryResult | null = null;
  let cacheWrite: PromiseLike<unknown> = Promise.resolve();
  const { data: cached } = await supabase
    .from("ai_cache")
    .select("result")
    .eq("key", key)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (cached) {
    const parsed = searchQueryZod.safeParse(cached.result);
    if (parsed.success) result = parsed.data;
  }

  if (!result) {
    const { data: allowed, error } = await supabase.rpc("rate_limit_hit", {
      p_key: ipKey(headers),
      p_action: FEATURE,
      p_limit: config.rateLimits.aiSearchPerDayAnonymous,
      p_retention_hours: config.rateLimits.ipHashRetentionHours,
    });
    if (error) throw new Error(`rate_limit_hit: ${error.message}`);
    if (!allowed) return { status: "rate_limited" };

    const today = new Date().toISOString().slice(0, 10);
    const out = await generateStructured(
      {
        feature: FEATURE,
        tier: "fast",
        system: searchQuerySystem(today, config.search.driveTimesMin),
        user: q,
        schemaName: "trip_search_filters",
        schema: searchQuerySchema(config.search.driveTimesMin, config.routing.maxNights),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        reasoningEffort: searchQueryReasoningEffort,
      },
      searchQueryZod,
    );
    result = out.data;
    // Stored while the place is geocoded below (Promise.resolve starts the lazy query now).
    cacheWrite = Promise.resolve(
      supabase.from("ai_cache").upsert({
        key,
        feature: FEATURE,
        result,
        expires_at: new Date(Date.now() + config.aiCache.searchHours * 3600_000).toISOString(),
      }),
    );
  }

  if (!result.isTripSearch) {
    await cacheWrite;
    return { status: "not_trip" };
  }

  const f: SearchFilters = { q };
  if (result.nights !== null) f.nights = Math.min(result.nights, 3) as Nights;
  if (result.difficulty) f.difficulty = result.difficulty;
  if (result.overnight?.length) f.overnight = [...new Set(result.overnight)];
  if (result.place) {
    const place = await geocode(result.place.name, config, { lat: result.place.lat, lon: result.place.lon });
    if (place) {
      f.place = place.label;
      f.lat = place.lat;
      f.lon = place.lon;
    }
  }
  if (result.wholeFinland) f.driveTime = "all";
  else if (result.driveTimeMin && config.search.driveTimesMin.includes(result.driveTimeMin)) {
    f.driveTime = result.driveTimeMin;
  }
  if (result.shapes?.length) f.shapes = [...new Set(result.shapes)];
  if (result.season) f.season = result.season;
  if (result.minScore) f.minScore = result.minScore;
  if (result.nearWater) f.nearWater = true;
  if (result.protectedArea) f.protectedArea = true;
  await cacheWrite;
  return { status: "ok", filters: f, needsLocation: result.nearMe && !f.place };
}
