import type { RouteDetails } from "@/lib/routes/details";

/** Place names that are only numbers (ids from the source data) are no names. */
export const isRealName = (name: string | null | undefined): name is string => !!name && !/^\d+$/.test(name.trim());

/** Unnamed places on the way are not good enough to name the start after. */
const NON_LANDMARK_CATEGORIES = new Set(["parking", "toilet", "water"]);

/**
 * A name to hang on an unnamed start or parking place: the nearest named place
 * along the route within `withinKm` of the start, else the municipality, else
 * the official route's name. Null when none is known.
 */
export function startPlaceHint(route: RouteDetails, withinKm: number): string | null {
  const nearest = route.placesAlong.find(
    (p) => p.km <= withinKm && !NON_LANDMARK_CATEGORIES.has(p.category) && isRealName(p.name),
  );
  if (nearest?.name) return nearest.name;
  if (route.municipality) return route.municipality;
  return route.kind === "official" && isRealName(route.name) ? route.name : null;
}
