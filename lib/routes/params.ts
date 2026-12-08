/**
 * Route search parameters (SPEC.md "Reittien kokoamisalgoritmi" → "Syöte"):
 * validation, normalisation and the cache key (params_hash). Pure module,
 * shared by the server (lib/routes/search.ts) and scripts.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

import type { AppConfig } from "@/config/app-config";

export const difficulties = ["easy", "moderate", "hard"] as const;
export const overnightTypes = ["hut", "lean_to", "camp_site", "wild_camp"] as const;
export const routeShapes = ["any", "loop", "out_and_back", "point_to_point"] as const;
export const seasons = ["summer", "winter"] as const;

export type Difficulty = (typeof difficulties)[number];
export type OvernightType = (typeof overnightTypes)[number];

/** Search centre is rounded to this many decimals (~100 m) so nearby searches share the cache. */
const COORD_DECIMALS = 3;

export function routeSearchSchema(config: AppConfig) {
  const [west, south, east, north] = config.map.maxBounds;
  return z.object({
    lon: z.number().min(west).max(east),
    lat: z.number().min(south).max(north),
    radiusKm: z.number().positive().max(config.routing.maxSearchRadiusKm),
    nights: z.number().int().min(0).max(config.routing.maxNights),
    /** "any": one run over the widest day window, each route classified afterwards. */
    difficulty: z.enum([...difficulties, "any"]),
    overnightTypes: z.array(z.enum(overnightTypes)).min(1),
    shape: z.enum(routeShapes).default("any"),
    season: z.enum(seasons).default("summer"),
    nearWater: z.boolean().default(false),
  });
}

export type RouteSearchParams = z.infer<ReturnType<typeof routeSearchSchema>>;

export function normalizeParams(p: RouteSearchParams): RouteSearchParams {
  const round = (v: number) => Number(v.toFixed(COORD_DECIMALS));
  return {
    ...p,
    lon: round(p.lon),
    lat: round(p.lat),
    overnightTypes: [...new Set(p.overnightTypes)].sort(),
  };
}

/**
 * Cache key of a search: normalised parameters plus the config sections the
 * builder uses, so a config change never serves routes built with old values.
 */
export function paramsHash(p: RouteSearchParams, config: AppConfig): string {
  const relevant = { difficulty: config.difficulty, routing: config.routing, scoring: config.scoring };
  return createHash("sha256")
    .update(JSON.stringify({ p: normalizeParams(p), c: relevant }))
    .digest("hex")
    .slice(0, 32);
}
