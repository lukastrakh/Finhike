/** Display name of a route: its own name, else composed from its overnights or stops. */
type TitleRoute = {
  name: string | null;
  lengthKm: number;
  overnights?: { name: string | null }[];
  stages?: { overnightType: string | null; to: { name: string | null } | null }[];
  highlights?: string[];
  placesAlong?: { name: string | null; category: string }[];
};

type Translate = (key: "routeVia" | "unnamedRoute", values: Record<string, string | number>) => string;

const STOP_CATEGORIES = new Set(["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site", "viewpoint"]);

/** Lengths written into source names ("… 24 km", "(10,7 km)") are often wrong, so they never show; the computed length is shown separately. */
const WRITTEN_LENGTH = /\s*[(,–-]?\s*\d+(?:[.,]\d+)?\s*km\b\s*\)?/gi;

export const stripWrittenLength = (name: string): string =>
  name.replace(WRITTEN_LENGTH, " ").replace(/\s{2,}/g, " ").replace(/[\s,–-]+$/, "").trim();

export function routeTitle(r: TitleRoute, t: Translate, formatKm?: (km: number) => string): string {
  const own = r.name ? stripWrittenLength(r.name) : "";
  if (own) return own;
  const overnights =
    r.overnights?.map((o) => o.name) ??
    r.stages?.filter((s) => s.overnightType).map((s) => s.to?.name ?? null) ??
    [];
  const named = overnights.filter((n): n is string => Boolean(n));
  const stops =
    r.highlights ?? r.placesAlong?.filter((p) => p.name && STOP_CATEGORIES.has(p.category)).map((p) => p.name!) ?? [];
  const points = named.length ? named : stops;
  if (points.length >= 2) return t("routeVia", { from: points[0], to: points[points.length - 1] });
  if (points.length === 1) return points[0];
  return t("unnamedRoute", { km: formatKm ? formatKm(r.lengthKm) : String(r.lengthKm).replace(".", ",") });
}
