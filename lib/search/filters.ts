/**
 * Trip search filters (SPEC.md "Haku ja suodattimet") and their URL form.
 * Pure module: used by the client (chips, URL state) and the server (API).
 *
 * URL parameters are Finnish so shared links read naturally:
 *   q=…                  free text (AI search)
 *   kesto=0|1|2|3        day trip / 1 / 2 / 3+ nights
 *   vaikeus=helppo|keskivaativa|vaativa
 *   yopyminen=teltta,tupa,laavu
 *   paikka=…&lat=…&lon=… search centre (place label; no label = own location)
 *   ajoaika=30|60|120|180|kaikki
 *   tyyppi=rengas,osittain,edestakainen,paasta
 *   sesonki=kesa|talvi
 *   pisteet=0–100        minimum score
 *   vesi=1               overnight places near water
 *   suojelu=1            runs partly in a protected area
 *   reitti=<slug>        selected result (map page)
 */

export const nightOptions = [0, 1, 2, 3] as const; // 3 = "3+"
export const difficultyOptions = ["easy", "moderate", "hard"] as const;
export const overnightOptions = ["tent", "hut", "lean_to"] as const;
export const shapeOptions = ["loop", "partial_out_and_back", "out_and_back", "point_to_point"] as const;
export const seasonOptions = ["summer", "winter"] as const;

export type Nights = (typeof nightOptions)[number];
export type DifficultyFilter = (typeof difficultyOptions)[number];
export type OvernightFilter = (typeof overnightOptions)[number];
export type ShapeFilter = (typeof shapeOptions)[number];
export type SeasonFilter = (typeof seasonOptions)[number];

export type SearchFilters = {
  q?: string;
  nights?: Nights;
  difficulty?: DifficultyFilter;
  overnight?: OvernightFilter[];
  place?: string;
  lat?: number;
  lon?: number;
  /** Minutes, or "all" for the whole of Finland. */
  driveTime?: number | "all";
  shapes?: ShapeFilter[];
  season?: SeasonFilter;
  minScore?: number;
  nearWater?: boolean;
  protectedArea?: boolean;
  route?: string;
};

const difficultyUrl: Record<DifficultyFilter, string> = { easy: "helppo", moderate: "keskivaativa", hard: "vaativa" };
const overnightUrl: Record<OvernightFilter, string> = { tent: "teltta", hut: "tupa", lean_to: "laavu" };
const shapeUrl: Record<ShapeFilter, string> = {
  loop: "rengas",
  partial_out_and_back: "osittain",
  out_and_back: "edestakainen",
  point_to_point: "paasta",
};
const seasonUrl: Record<SeasonFilter, string> = { summer: "kesa", winter: "talvi" };

function invert<K extends string>(m: Record<K, string>): Record<string, K> {
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<string, K>;
}
const difficultyFromUrl = invert(difficultyUrl);
const overnightFromUrl = invert(overnightUrl);
const shapeFromUrl = invert(shapeUrl);
const seasonFromUrl = invert(seasonUrl);

/** Parameters that belong to the search (others, e.g. map state, are left alone). */
export const searchParamKeys = [
  "q",
  "kesto",
  "vaikeus",
  "yopyminen",
  "paikka",
  "lat",
  "lon",
  "ajoaika",
  "tyyppi",
  "sesonki",
  "pisteet",
  "vesi",
  "suojelu",
  "reitti",
] as const;

function list<T extends string>(value: string | null, map: Record<string, T>): T[] | undefined {
  if (!value) return undefined;
  const out = [...new Set(value.split(",").map((v) => map[v]).filter((v): v is T => Boolean(v)))];
  return out.length ? out : undefined;
}

function num(value: string | null, min: number, max: number): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

type ParamsLike = { get(name: string): string | null };

export function parseSearchParams(p: ParamsLike, driveTimes: readonly number[]): SearchFilters {
  const f: SearchFilters = {};
  const q = p.get("q")?.trim();
  if (q) f.q = q;
  const nights = num(p.get("kesto"), 0, 3);
  if (nights !== undefined && Number.isInteger(nights)) f.nights = nights as Nights;
  const d = difficultyFromUrl[p.get("vaikeus") ?? ""];
  if (d) f.difficulty = d;
  f.overnight = list(p.get("yopyminen"), overnightFromUrl);
  const place = p.get("paikka")?.trim();
  if (place) f.place = place;
  const lat = num(p.get("lat"), -90, 90);
  const lon = num(p.get("lon"), -180, 180);
  if (lat !== undefined && lon !== undefined) {
    f.lat = lat;
    f.lon = lon;
  }
  const drive = p.get("ajoaika");
  if (drive === "kaikki") f.driveTime = "all";
  else if (drive && driveTimes.includes(Number(drive))) f.driveTime = Number(drive);
  f.shapes = list(p.get("tyyppi"), shapeFromUrl);
  const s = seasonFromUrl[p.get("sesonki") ?? ""];
  if (s) f.season = s;
  const score = num(p.get("pisteet"), 0, 100);
  if (score) f.minScore = Math.round(score);
  if (p.get("vesi") === "1") f.nearWater = true;
  if (p.get("suojelu") === "1") f.protectedArea = true;
  const route = p.get("reitti")?.trim();
  if (route && /^[a-z0-9-]{1,120}$/.test(route)) f.route = route;
  for (const k of Object.keys(f) as (keyof SearchFilters)[]) if (f[k] === undefined) delete f[k];
  return f;
}

/** URL parameters for filters, merged into `base` (non-search parameters kept). */
export function toSearchParams(f: SearchFilters, base?: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(base);
  for (const k of searchParamKeys) out.delete(k);
  if (f.q) out.set("q", f.q);
  if (f.nights !== undefined) out.set("kesto", String(f.nights));
  if (f.difficulty) out.set("vaikeus", difficultyUrl[f.difficulty]);
  if (f.overnight?.length) out.set("yopyminen", f.overnight.map((o) => overnightUrl[o]).join(","));
  if (f.place) out.set("paikka", f.place);
  if (f.lat !== undefined && f.lon !== undefined) {
    out.set("lat", f.lat.toFixed(4));
    out.set("lon", f.lon.toFixed(4));
  }
  if (f.driveTime !== undefined) out.set("ajoaika", f.driveTime === "all" ? "kaikki" : String(f.driveTime));
  if (f.shapes?.length) out.set("tyyppi", f.shapes.map((s) => shapeUrl[s]).join(","));
  if (f.season) out.set("sesonki", seasonUrl[f.season]);
  if (f.minScore) out.set("pisteet", String(f.minScore));
  if (f.nearWater) out.set("vesi", "1");
  if (f.protectedArea) out.set("suojelu", "1");
  if (f.route) out.set("reitti", f.route);
  return out;
}

/** True when the filters (not just the text or the selected route) define a search. */
export function hasFilters(f: SearchFilters): boolean {
  return (
    f.nights !== undefined ||
    f.difficulty !== undefined ||
    Boolean(f.overnight?.length) ||
    f.lat !== undefined ||
    f.place !== undefined ||
    f.driveTime !== undefined ||
    Boolean(f.shapes?.length) ||
    f.season !== undefined ||
    Boolean(f.minScore) ||
    Boolean(f.nearWater) ||
    Boolean(f.protectedArea)
  );
}

/** Search key for fetching results: everything except the selected route. */
export function resultsKey(f: SearchFilters): string {
  const rest: SearchFilters = { ...f };
  delete rest.route;
  delete rest.q;
  return toSearchParams(rest).toString();
}
