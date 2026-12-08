import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { placeCategories } from "@/config/place-types";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { createSupabasePublicClient } from "@/lib/supabase/public";

const placeDetailsSchema = z.object({
  id: z.string(),
  category: z.enum(placeCategories),
  name: z.string().nullable(),
  description: z.string().nullable(),
  source: z.string(),
  source_refs: z.array(z.string()),
  attributes: z.record(z.string(), z.unknown()),
  lon: z.number(),
  lat: z.number(),
  near_water_m: z.number().nullable(),
  in_protected_area: z.boolean().nullable(),
  updated_at: z.string(),
  protected_area: z
    .object({ name: z.string().nullable(), kind: z.enum(["national_park", "strict_reserve", "nature_reserve"]) })
    .nullable(),
  parking: z
    .object({
      id: z.string(),
      name: z.string().nullable(),
      distance_m: z.number().nullable(),
      lon: z.number(),
      lat: z.number(),
    })
    .nullable(),
  routes: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      route_type: z.string(),
      length_m: z.number().nullable(),
      distance_m: z.number(),
    }),
  ),
});

export type PlaceDetails = z.infer<typeof placeDetailsSchema>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Place page data, cached for a day (the import runs weekly). Null if unknown or removed. */
export async function getPlaceDetails(id: string): Promise<PlaceDetails | null> {
  "use cache";
  cacheLife("days");
  cacheTag("places", `place:${id}`);
  if (!UUID.test(id)) return null;
  const config = await getCachedAppConfig();
  const { data, error } = await createSupabasePublicClient().rpc("place_details", {
    p_id: id,
    p_routes_within_m: config.places.routesWithinM,
    p_routes_limit: config.places.routesLimit,
  });
  if (error) throw new Error(`place_details failed: ${error.message}`);
  if (data === null) return null;
  return placeDetailsSchema.parse(data);
}
