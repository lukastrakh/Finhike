import "server-only";

import { createHash } from "node:crypto";

import { cacheLife, cacheTag } from "next/cache";

import type { AppConfig } from "@/config/app-config";
import { currentModel, generateStructured } from "@/lib/ai";
import {
  countWords,
  routeDescriptionSchema,
  routeDescriptionSystem,
  routeDescriptionVersion,
  routeDescriptionZod,
} from "@/lib/ai/prompts/route-description";
import type { RouteDetails } from "@/lib/routes/details";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import messages from "@/messages/fi.json";

const FEATURE = "route-description";
const LOCALE = "fi";
/** About 150 Finnish words plus the reasoning tokens of reasoning models. */
const MAX_OUTPUT_TOKENS = 2500;
/** Overnight and stop categories named in the description input. */
const NAMED_CATEGORIES = new Set(["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site", "viewpoint"]);

export class DescriptionLimitError extends Error {}

/** The route facts the model may use (SPEC: only the route's own data). */
export function descriptionInput(r: RouteDetails) {
  const raw = r.subscores?.raw ?? {};
  const counts: Record<string, number> = {};
  for (const p of r.placesAlong) counts[p.category] = (counts[p.category] ?? 0) + 1;
  return {
    name: r.name,
    kind: r.kind,
    municipality: r.municipality,
    protectedAreas: r.protectedAreas,
    lengthKm: r.lengthKm,
    // Official routes can be walked at any pace: no days or difficulty.
    days: r.kind === "official" ? null : r.storedDays,
    ascentM: r.ascentM,
    descentM: r.descentM,
    // The same words as the page labels, so the text matches them.
    difficulty: r.kind === "official" ? null : messages.difficulty[r.difficulty],
    shape: messages.search.shapes[r.shape],
    season: r.kind === "official" ? null : r.season,
    unmarkedConnectorKm: r.connectorKm,
    shareNearWater: raw.near_water_share ?? null,
    shareInProtectedArea: raw.protected_share ?? null,
    shareOffRoad: raw.off_road_share ?? null,
    roadCrossingsPer10km: raw.crossings_per_10km ?? null,
    stages: r.stages.map((s) => ({
      day: s.day,
      km: s.lengthKm,
      ascentM: s.ascentM,
      from: s.from ? { name: s.from.name, type: s.from.category } : null,
      to: s.to ? { name: s.to.name, type: s.to.category } : null,
      overnight: s.overnightType,
    })),
    placesAlong: r.placesAlong
      .filter((p) => p.name && NAMED_CATEGORIES.has(p.category))
      .map((p) => ({ name: p.name, type: p.category, km: p.km })),
    placeCountsAlong: counts,
    sourceDescription: r.official?.description ?? null,
  };
}

export type DescriptionRequest = {
  id: string;
  slug: string;
  stored: string | null;
  storedHash: string | null;
  input: ReturnType<typeof descriptionInput>;
  hash: string;
};

export function descriptionRequest(r: RouteDetails): DescriptionRequest {
  const input = descriptionInput(r);
  const { provider, model } = currentModel("fast");
  const hash = createHash("sha256")
    .update(JSON.stringify([FEATURE, routeDescriptionVersion, LOCALE, provider, model, input]))
    .digest("hex");
  return { id: r.id, slug: r.slug, stored: r.aiDescription, storedHash: r.aiDescriptionHash, input, hash };
}

/**
 * AI description for a route, written once and stored in
 * routes.ai_description (renewed only when ai_description_hash changes:
 * new data, prompt, provider or model). Cached per hash. Throws when it
 * cannot be written (errors are not cached).
 */
export async function getRouteDescription(req: DescriptionRequest, config: AppConfig): Promise<string> {
  "use cache";
  cacheLife("days");
  cacheTag("routes", `route:${req.slug}`);
  const { hash } = req;

  if (req.stored && req.storedHash === hash) return req.stored;
  const supabase = createSupabaseAdminClient();
  const { data: stored } = await supabase
    .from("routes")
    .select("ai_description, ai_description_hash")
    .eq("id", req.id)
    .maybeSingle();
  if (stored?.ai_description && stored.ai_description_hash === hash) return stored.ai_description;

  const { data: allowed, error } = await supabase.rpc("rate_limit_hit", {
    p_key: "global",
    p_action: FEATURE,
    p_limit: config.rateLimits.routeDescriptionsPerDay,
    p_retention_hours: config.rateLimits.ipHashRetentionHours,
  });
  if (error) throw new Error(`rate_limit_hit: ${error.message}`);
  if (!allowed) throw new DescriptionLimitError("daily route description limit reached");

  const minWords = config.routePage.descriptionMinWords;
  const maxWords = config.routePage.descriptionMaxWords;
  const out = await generateStructured(
    {
      feature: FEATURE,
      tier: "fast",
      system: routeDescriptionSystem(minWords, maxWords),
      user: JSON.stringify(req.input),
      schemaName: "route_description",
      schema: routeDescriptionSchema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
    routeDescriptionZod,
  );
  const text = out.data.description;
  const words = countWords(text);
  // Small misses are fine; a far too short or long text is a failed answer.
  if (words < minWords / 2 || words > maxWords * 1.5) throw new Error(`description length ${words} words`);

  await supabase.from("routes").update({ ai_description: text, ai_description_hash: hash }).eq("id", req.id);
  return text;
}
