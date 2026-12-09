import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { AppConfig } from "@/config/app-config";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export type ExplorePark = { name: string; lat: number; lon: number };
export type ExploreRoute = { slug: string; name: string };

/** National parks with at least one official route (public.national_parks_with_routes). */
export async function getParksWithRoutes(): Promise<ExplorePark[]> {
  "use cache";
  cacheLife("days");
  cacheTag("routes");
  const { data, error } = await createSupabasePublicClient().rpc("national_parks_with_routes");
  if (error) {
    console.error("parks with routes:", error.message);
    return [];
  }
  return (data ?? []) as ExplorePark[];
}

/**
 * Best-scoring official summer hiking and nature trails (exploreRouteTypes)
 * of at least exploreMinRouteKm, one per
 * name (Lipas has some routes split into parts with the same name).
 */
export async function getTopRoutes(config: AppConfig["home"]): Promise<ExploreRoute[]> {
  "use cache";
  cacheLife("days");
  cacheTag("routes");
  const { data, error } = await createSupabasePublicClient()
    .from("routes")
    .select("slug, name, official_routes!inner(route_type)")
    .eq("kind", "official")
    .neq("season", "winter")
    .not("name", "is", null)
    .not("score_final", "is", null)
    .gte("length_km", config.exploreMinRouteKm)
    .in("official_routes.route_type", config.exploreRouteTypes)
    .order("score_final", { ascending: false })
    .limit(config.exploreTopRoutes * 2);
  if (error) {
    console.error("top routes:", error.message);
    return [];
  }
  const seen = new Set<string>();
  const out: ExploreRoute[] = [];
  for (const r of (data ?? []) as ExploreRoute[]) {
    if (seen.has(r.name)) continue;
    seen.add(r.name);
    out.push(r);
    if (out.length >= config.exploreTopRoutes) break;
  }
  return out;
}
