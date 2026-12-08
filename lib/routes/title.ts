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

export function routeTitle(r: TitleRoute, t: Translate, formatKm?: (km: number) => string): string {
  if (r.name) return r.name;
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
