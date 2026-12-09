import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { placeCategories } from "@/config/place-types";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { ROUTE_SLUG_PATTERN } from "@/lib/not-found/exists";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const difficulty = z.enum(["easy", "moderate", "hard"]);
const point = z.object({ lon: z.number(), lat: z.number() });
const placeRef = z.object({ id: z.string(), name: z.string().nullable(), category: z.enum(placeCategories) });

const routeDetailsSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string().nullable(),
  kind: z.enum(["official", "generated", "curated"]),
  trustBadge: z.enum(["official", "generated", "user_verified", "editors_pick"]),
  lengthKm: z.number(),
  days: z.number().int(),
  storedDays: z.number().int(),
  ascentM: z.number().nullable(),
  descentM: z.number().nullable(),
  connectorKm: z.number(),
  difficulty,
  shape: z.enum(["loop", "partial_out_and_back", "out_and_back", "point_to_point"]),
  season: z.enum(["summer", "winter", "both"]),
  score: z.number().nullable(),
  subscores: z
    .object({
      scenery: z.number().nullable().optional(),
      tranquility: z.number().nullable().optional(),
      services: z.number().nullable().optional(),
      raw: z.record(z.string(), z.number().nullable()).optional(),
    })
    .nullable(),
  aiDescription: z.string().nullable(),
  aiDescriptionHash: z.string().nullable(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  start: point,
  end: point,
  geometry: z.custom<GeoJSON.Geometry>((v) => typeof v === "object" && v !== null && "type" in v),
  official: z
    .object({
      lipasId: z.number(),
      routeType: z.string(),
      description: z.string().nullable(),
      municipality: z.string().nullable(),
    })
    .nullable(),
  municipality: z.string().nullable(),
  protectedAreas: z.array(
    z.object({ name: z.string(), kind: z.enum(["national_park", "strict_reserve", "nature_reserve"]) }),
  ),
  startParking: z.object({ id: z.string(), name: z.string().nullable(), distanceM: z.number() }).nullable(),
  stages: z.array(
    z.object({
      day: z.number().int(),
      lengthKm: z.number(),
      ascentM: z.number().nullable(),
      descentM: z.number().nullable(),
      connectorKm: z.number(),
      difficulty,
      overnightType: z.enum(["hut", "lean_to", "camp_site", "wild_camp"]).nullable(),
      from: placeRef.nullable(),
      to: placeRef.nullable(),
      endPoint: point.nullable(),
    }),
  ),
  placesAlong: z.array(placeRef.extend({ km: z.number() })),
  /** [km from start, elevation m] */
  profile: z.array(z.tuple([z.number(), z.number()])),
});

export type RouteDetails = z.infer<typeof routeDetailsSchema>;

async function load(slug: string, nights: number | null, fullGeometry: boolean): Promise<RouteDetails | null> {
  if (!ROUTE_SLUG_PATTERN.test(slug)) return null;
  const config = await getCachedAppConfig();
  const { data, error } = await createSupabaseAdminClient().rpc("route_details", {
    p_slug: slug,
    p_nights: nights,
    p_full_geometry: fullGeometry,
    p_cfg: config,
  });
  if (error) throw new Error(`route_details failed: ${error.message}`);
  if (data === null) return null;
  return routeDetailsSchema.parse(data);
}

/**
 * Route page data, cached per route and pace for an hour (generated routes
 * live routing.generatedRouteCacheDays; official ones change with the weekly
 * import). nights: duration from the search, applied to official routes.
 */
export async function getRouteDetails(slug: string, nights: number | null): Promise<RouteDetails | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("routes", `route:${slug}`);
  return load(slug, nights, false);
}

/** Unsimplified geometry for the GPX download (not cached: rare and large). */
export function getRouteForGpx(slug: string): Promise<RouteDetails | null> {
  return load(slug, null, true);
}
