import type { RouteDetails } from "@/lib/routes/details";

/** Place names that are only numbers (ids from the source data) are no names. */
export const isRealName = (name: string | null | undefined): name is string => !!name && !/^\d+$/.test(name.trim());

/**
 * An area name to hang on an unnamed start or parking place ("Pysäköinti, Espoo"):
 * the national park, else the municipality, else the official route's name.
 * Never a shelter or camp site name, which would read as the start itself.
 */
export function startPlaceHint(route: RouteDetails): string | null {
  const park = route.protectedAreas.find((a) => a.kind === "national_park" && isRealName(a.name));
  if (park) return park.name;
  if (route.municipality) return route.municipality;
  return route.kind === "official" && isRealName(route.name) ? route.name : null;
}
