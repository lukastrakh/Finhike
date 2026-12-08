import type { GearRouteInput } from "@/lib/gear/types";
import type { RouteDetails } from "@/lib/routes/details";

const OVERNIGHT = new Set(["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site"]);

/** The route facts for the gear list (SPEC: kesto, etapit, yöpymistavat, maasto, vesipisteet, suojelualueet). */
export function gearRouteInput(r: RouteDetails, title: string): GearRouteInput {
  const raw = r.subscores?.raw ?? {};
  const kms = (category: string) => r.placesAlong.filter((p) => p.category === category).map((p) => p.km);
  return {
    slug: r.slug,
    title,
    kind: r.kind,
    lengthKm: r.lengthKm,
    days: r.days,
    nights: r.days - 1,
    ascentM: r.ascentM,
    descentM: r.descentM,
    shape: r.shape,
    difficulty: r.kind === "official" ? null : r.difficulty,
    unmarkedConnectorKm: r.connectorKm,
    municipality: r.municipality,
    protectedAreas: r.protectedAreas,
    shareNearWater: raw.near_water_share ?? null,
    shareInProtectedArea: raw.protected_share ?? null,
    shareOffRoad: raw.off_road_share ?? null,
    stages: r.stages.map((s) => ({
      day: s.day,
      km: s.lengthKm,
      ascentM: s.ascentM,
      from: s.from ? { name: s.from.name, type: s.from.category } : null,
      to: s.to ? { name: s.to.name, type: s.to.category } : null,
      overnight: s.overnightType,
    })),
    overnightSitesAlong:
      r.kind === "official"
        ? r.placesAlong.filter((p) => OVERNIGHT.has(p.category)).map((p) => ({ name: p.name, type: p.category, km: p.km }))
        : [],
    waterPointsKm: kms("water"),
    campfireSitesKm: kms("campfire"),
    toiletsAlong: kms("toilet").length,
    startParking: r.startParking !== null,
  };
}

export function routeCentre(r: RouteDetails): { lat: number; lon: number } {
  const [w, s, e, n] = r.bbox;
  return { lat: (s + n) / 2, lon: (w + e) / 2 };
}
