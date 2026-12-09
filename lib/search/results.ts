import "server-only";

import type { AppConfig } from "@/config/app-config";
import { overnightCategories, type PlaceCategory } from "@/config/place-types";
import type { OvernightType } from "@/lib/routes/params";
import { searchRoutes } from "@/lib/routes/search";
import type { SearchFilters } from "@/lib/search/filters";
import { geocode } from "@/lib/search/geocode";
import type { RouteResult, SearchResponse } from "@/lib/search/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type { RouteResult, SearchResponse };

/** Resolves to null after ms (the work itself keeps running and stores its result for the next search). */
function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(0, ms));
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

const overnightTypes: Record<string, OvernightType[]> = {
  tent: ["camp_site", "wild_camp"],
  hut: ["hut"],
  lean_to: ["lean_to"],
};
const allOvernight: OvernightType[] = ["hut", "lean_to", "camp_site", "wild_camp"];

/** Place categories each overnight type accepts; a kota counts only without an overnight filter. */
const overnightTypeCategories: Record<OvernightType, PlaceCategory[]> = {
  hut: ["wilderness_hut", "reservable_hut"],
  lean_to: ["lean_to"],
  camp_site: ["camp_site"],
  wild_camp: ["camp_site"],
};
/** Overnight type shown in a day split for a place category (the builder types a kota as lean_to). */
const categoryOvernightType: Partial<Record<PlaceCategory, OvernightType>> = {
  lean_to: "lean_to",
  kota: "lean_to",
  wilderness_hut: "hut",
  reservable_hut: "hut",
  camp_site: "camp_site",
};

/** Overnight place categories a search accepts: always a subset of overnightCategories. */
function acceptedCategories(filter: OvernightType[] | null): PlaceCategory[] {
  if (!filter) return [...overnightCategories];
  const wanted = new Set(filter.flatMap((t) => overnightTypeCategories[t]));
  return overnightCategories.filter((c) => wanted.has(c));
}

/**
 * Results for a search: routes built for it around the centre (one builder
 * run; without a difficulty one run over the widest day window) plus official routes
 * within the drive-time radius, filtered and ordered by score in Postgres.
 */
export async function searchResults(f: SearchFilters, config: AppConfig): Promise<SearchResponse> {
  // One time budget for the whole request (V09): the route builder is not waited
  // for past the point where the results query still fits in search.requestBudgetMs.
  const deadline = Date.now() + config.search.requestBudgetMs;
  let centre: SearchResponse["centre"] = null;
  if (f.lat !== undefined && f.lon !== undefined) centre = { label: f.place ?? null, lat: f.lat, lon: f.lon };
  else if (f.place) {
    const g = await geocode(f.place, config);
    if (g) centre = { label: g.label, lat: g.lat, lon: g.lon };
  }

  const minutes = f.driveTime === "all" ? null : (f.driveTime ?? (centre ? config.search.defaultDriveTimeMin : null));
  const radiusKm =
    minutes === null || !centre
      ? null
      : Math.round((((minutes / 60) * config.driving.averageSpeedKmh) / config.driving.straightLineFactor) * 10) / 10;

  const overnight = f.overnight?.length ? [...new Set(f.overnight.flatMap((o) => overnightTypes[o]))] : allOvernight;
  const singleShape =
    f.shapes?.length === 1 && f.shapes[0] !== "partial_out_and_back" ? f.shapes[0] : ("any" as const);

  let ids: string[] = [];
  let timedOut = false;
  const built = Boolean(centre && f.nights !== undefined);
  if (centre && f.nights !== undefined) {
    const nights = f.nights === 3 ? config.search.multiNightBuildNights : f.nights;
    // No difficulty chosen: one builder run over the widest day window (classified per route).
    const difficulties = [f.difficulty ?? ("any" as const)];
    // The widest radius may time out before reaching the place itself, so the area
    // around the place is built in its own run first (cached and stored separately).
    const fullRadiusKm = Math.min(radiusKm ?? config.routing.maxSearchRadiusKm, config.routing.maxSearchRadiusKm);
    const radii = [...new Set([Math.min(config.search.nearBuildRadiusKm, fullRadiusKm), fullRadiusKm])];
    const builderMs = deadline - config.search.resultsReserveMs - Date.now();
    const runs = await Promise.allSettled(
      radii.flatMap((buildRadiusKm) => difficulties.map((difficulty) => ({ buildRadiusKm, difficulty }))).map(({ buildRadiusKm, difficulty }) =>
        searchRoutes(
          {
            lon: centre.lon,
            lat: centre.lat,
            radiusKm: buildRadiusKm,
            nights,
            difficulty,
            overnightTypes: overnight,
            shape: singleShape,
            season: f.season ?? "summer",
            nearWater: Boolean(f.nearWater),
          },
          config,
        ),
      ).map((run) => within(run, builderMs)),
    );
    for (const r of runs) {
      if (r.status === "fulfilled") {
        // null: still running in the database; its routes are cached for the next search.
        ids = ids.concat(r.value?.routeIds ?? []);
        timedOut ||= r.value?.timedOut ?? true;
      } else {
        console.error("route builder failed:", r.reason instanceof Error ? r.reason.message : r.reason);
        timedOut = true;
      }
    }
  }

  const query = () =>
    createSupabaseAdminClient().rpc("search_route_results", {
      p_filters: {
        lon: centre?.lon ?? null,
        lat: centre?.lat ?? null,
        radiusKm,
        nights: f.nights ?? null,
        nightsAtLeast: f.nights === 3,
        difficulty: f.difficulty ?? null,
        overnight: f.overnight?.length ? overnight : null,
        acceptedCategories: acceptedCategories(f.overnight?.length ? overnight : null),
        categoryTypes: categoryOvernightType,
        shapes: f.shapes?.length ? f.shapes : null,
        season: f.season ?? "summer",
        minScore: f.minScore ?? 0,
        nearWater: Boolean(f.nearWater),
        protectedArea: Boolean(f.protectedArea),
      },
      p_generated: ids,
      p_cfg: config,
    });
  let { data, error } = await query();
  // A cold database may time out once; the second try runs warm.
  if (error && Date.now() < deadline) {
    console.error("search_route_results failed, retrying:", error.message);
    ({ data, error } = await query());
  }
  if (error) throw new Error(`search_route_results: ${error.message}`);
  return { routes: (data ?? []) as RouteResult[], centre, radiusKm, built, timedOut };
}
