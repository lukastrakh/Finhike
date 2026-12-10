import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { AppConfig } from "@/config/app-config";
import { compareFi } from "@/lib/sort";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export type ExplorePark = { name: string; lat: number; lon: number };
export type ExploreRoute = { slug: string; name: string };

/** All national parks (public.national_parks_with_routes). */
export async function getParksWithRoutes(): Promise<ExplorePark[]> {
  "use cache";
  cacheLife("days");
  cacheTag("routes");
  const { data, error } = await createSupabasePublicClient().rpc("national_parks_with_routes");
  if (error) {
    console.error("parks with routes:", error.message);
    return [];
  }
  // Sorted here: the database collation does not follow Finnish order.
  return ((data ?? []) as ExplorePark[]).sort((a, b) => compareFi(a.name, b.name));
}

/** Tidy a Lipas route name: drop a "/Place" suffix, capitalise acronyms. */
function cleanRouteName(name: string, config: AppConfig["home"]): string {
  let out = name.split("/")[0].trim();
  for (const a of config.exploreNameAcronyms) {
    out = out.replace(new RegExp(`\\b${a}\\b`, "gi"), a);
  }
  return out;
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
    .limit(config.exploreTopRoutes * 4);
  if (error) {
    console.error("top routes:", error.message);
    return [];
  }
  const seen = new Set<string>();
  const out: ExploreRoute[] = [];
  const excluded = config.exploreExcludeNameWords.map((w) => w.toLowerCase());
  for (const r of (data ?? []) as ExploreRoute[]) {
    if (excluded.some((w) => r.name.toLowerCase().includes(w))) continue;
    const name = cleanRouteName(r.name, config);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ slug: r.slug, name });
    if (out.length >= config.exploreTopRoutes) break;
  }
  return out;
}
