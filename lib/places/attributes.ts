/**
 * Normalises source attributes (OSM tags, Lipas fields) into facility items
 * for the place page. Sources disagree on value spelling ("yes", "true",
 * true), so everything goes through truthy()/falsy().
 */

export type Facility =
  | { key: "capacity" | "beds"; count: number }
  | { key: "maintainer"; name: string }
  | { key: "phone"; phone: string }
  | {
      key:
        | "fireplace"
        | "stove"
        | "firewood"
        | "toilet"
        | "drinkingWater"
        | "drinkingWaterNo"
        | "reservable"
        | "notReservable"
        | "fee"
        | "free"
        | "wheelchair"
        | "wheelchairLimited"
        | "dayUse";
    };

const TRUTHY = new Set(["yes", "true", "1", "designated", "required", "only"]);
const FALSY = new Set(["no", "false", "0"]);

const text = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : typeof v === "boolean" ? String(v) : "");
const truthy = (v: unknown) => v === true || TRUTHY.has(text(v));
const falsy = (v: unknown) => v === false || FALSY.has(text(v));
const count = (v: unknown) => {
  const n = typeof v === "number" ? v : parseInt(text(v), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function facilitiesFrom(attrs: Record<string, unknown>): Facility[] {
  const out: Facility[] = [];

  const capacity = count(attrs.capacity);
  if (capacity) out.push({ key: "capacity", count: capacity });
  const beds = count(attrs.beds);
  if (beds) out.push({ key: "beds", count: beds });

  const fireplace = text(attrs.fireplace);
  if (fireplace === "stove") out.push({ key: "stove" });
  else if (truthy(attrs.fireplace)) out.push({ key: "fireplace" });
  if (truthy(attrs.firewood)) out.push({ key: "firewood" });

  if (truthy(attrs.toilet) || truthy(attrs.toilets)) out.push({ key: "toilet" });

  if (truthy(attrs.drinking_water)) out.push({ key: "drinkingWater" });
  else if (falsy(attrs.drinking_water)) out.push({ key: "drinkingWaterNo" });

  if (truthy(attrs.reservation)) out.push({ key: "reservable" });
  else if (falsy(attrs.reservation)) out.push({ key: "notReservable" });

  if (truthy(attrs.fee)) out.push({ key: "fee" });
  else if (falsy(attrs.fee) || attrs.free_use === true) out.push({ key: "free" });

  const wheelchair = text(attrs.wheelchair);
  if (wheelchair === "limited") out.push({ key: "wheelchairLimited" });
  else if (truthy(attrs.wheelchair)) out.push({ key: "wheelchair" });

  if (truthy(attrs.day_use)) out.push({ key: "dayUse" });

  const maintainer = attrs.maintainer ?? attrs.operator;
  if (typeof maintainer === "string" && maintainer.trim()) out.push({ key: "maintainer", name: maintainer.trim() });
  if (typeof attrs.phone === "string" && attrs.phone.trim()) out.push({ key: "phone", phone: attrs.phone.trim() });

  return out;
}

/** Website from attributes, only http(s) URLs (bare domains get https://). */
export function websiteFrom(attrs: Record<string, unknown>): string | null {
  const raw = attrs.website ?? attrs.www;
  if (typeof raw !== "string" || !raw.trim()) return null;
  const candidate = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export type SourceLink = { kind: "lipas" | "osm"; id: string; url: string };

const OSM_TYPES: Record<string, string> = { n: "node", w: "way", r: "relation" };

/** Links to the source records ("lipas:123", "osm:n456"). */
export function sourceLinks(refs: string[]): SourceLink[] {
  const out: SourceLink[] = [];
  for (const ref of refs) {
    const lipas = /^lipas:(\d+)$/.exec(ref);
    if (lipas) {
      out.push({ kind: "lipas", id: lipas[1], url: `https://www.lipas.fi/liikuntapaikat/${lipas[1]}` });
      continue;
    }
    const osm = /^osm:([nwr])(\d+)$/.exec(ref);
    if (osm) out.push({ kind: "osm", id: osm[1] + osm[2], url: `https://www.openstreetmap.org/${OSM_TYPES[osm[1]]}/${osm[2]}` });
  }
  return out;
}
