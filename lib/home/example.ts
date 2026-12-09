import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getGearList } from "@/lib/gear/service";
import type { GearList } from "@/lib/gear/types";
import { getRouteDetails } from "@/lib/routes/details";
import { startPlaceHint } from "@/lib/routes/start-name";
import { createSupabasePublicClient } from "@/lib/supabase/public";

const lonLat = z.tuple([z.number(), z.number()]);

/** Snapshot written by scripts/home/pick-example.ts (featured_examples.route). */
const exampleRouteSchema = z.object({
  slug: z.string(),
  name: z.string().nullable(),
  days: z.number().int(),
  nights: z.number().int(),
  lengthKm: z.number(),
  ascentM: z.number().nullable(),
  difficulty: z.enum(["easy", "moderate", "hard"]).nullable(),
  shape: z.string(),
  score: z.number().nullable(),
  startDate: z.string(),
  overnights: z.array(
    z.object({
      id: z.string().nullable(),
      name: z.string().nullable(),
      type: z.string(),
      category: z.string().nullable(),
      day: z.number().int(),
      km: z.number(),
      point: lonLat,
    }),
  ),
  line: z.array(lonLat).min(2),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});

export type ExampleRoute = z.infer<typeof exampleRouteSchema>;
/** startPlace: a name for the unnamed start (nearest named place or the municipality), null if unknown or the route has expired. */
export type HomeExample = { route: ExampleRoute; gear: GearList; startPlace: string | null };

/**
 * The home page example: a real route and the real gear list made for it.
 * Null when missing or invalid (the sections that need it are then hidden).
 */
export async function getHomeExample(key: string): Promise<HomeExample | null> {
  "use cache";
  cacheLife("days");
  cacheTag("featured-examples");
  const { data, error } = await createSupabasePublicClient()
    .from("featured_examples")
    .select("route, gear_list_token")
    .eq("key", key)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("featured example:", error.message);
    return null;
  }
  const route = exampleRouteSchema.safeParse(data.route);
  if (!route.success) {
    console.error("featured example: invalid route snapshot");
    return null;
  }
  const gear = await getGearList(data.gear_list_token);
  if (!gear) return null;
  let startPlace: string | null = null;
  try {
    const details = await getRouteDetails(route.data.slug, null);
    if (details) startPlace = startPlaceHint(details, (await getCachedAppConfig()).routePage.startNameWithinKm);
  } catch (e) {
    console.error("featured example start name:", e instanceof Error ? e.message : e);
  }
  return { route: route.data, gear, startPlace };
}

/**
 * Which of these routes still exist (generated routes expire). Example plans
 * link to the route page while it exists and to the same search after that.
 */
export async function getLiveRouteSlugs(slugs: string[]): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("featured-examples");
  const { data, error } = await createSupabasePublicClient()
    .from("routes")
    .select("slug")
    .in("slug", slugs)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  if (error) {
    console.error("example routes:", error.message);
    return [];
  }
  return data.map((r) => r.slug as string);
}
