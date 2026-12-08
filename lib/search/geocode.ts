import "server-only";

import type { AppConfig } from "@/config/app-config";
import { mmlFetch } from "@/lib/mml";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Place name → coordinates with the MML geocoder (geographic names), cached
 * in geocode_cache. Names are ambiguous (dozens of "Koli"), so:
 *  - with approximate coordinates (from the AI), the candidate closest to
 *    them wins if it is within search.geocodeMatchKm;
 *  - otherwise matching names (exact or prefix) are ranked by place type:
 *    municipalities, national parks, villages, then other features.
 */

const ENDPOINT = "https://avoin-paikkatieto.maanmittauslaitos.fi/geocoding/v2/pelias/search";

/** MML place type groups, most likely search targets first. */
const TYPE_GROUP_RANK = ["401", "501", "301", "302", "303", "101", "102"];

export type GeoPlace = { label: string; lat: number; lon: number };
type Candidate = GeoPlace & { group: string };

function normalize(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}

async function candidates(name: string, config: AppConfig): Promise<Candidate[]> {
  const query = normalize(name);
  const supabase = createSupabaseAdminClient();
  const since = new Date(Date.now() - config.search.geocodeCacheDays * 86400_000).toISOString();
  const { data: hit } = await supabase
    .from("geocode_cache")
    .select("result")
    .eq("query", query)
    .gt("created_at", since)
    .maybeSingle();
  if (hit) return hit.result as Candidate[];

  const url = `${ENDPOINT}?${new URLSearchParams({
    text: name.trim(),
    size: String(config.search.geocodeCandidates),
    lang: "fin",
    crs: "EPSG:4326",
    sources: "geographic-names",
  })}`;
  const res = await mmlFetch(url);
  if (!res.ok) throw new Error(`MML geocoding ${res.status}`);
  const body = (await res.json()) as {
    features?: { geometry: { coordinates: [number, number] }; properties: { label?: string; placeTypeGroup?: string } }[];
  };
  const out: Candidate[] = (body.features ?? []).map((f) => ({
    label: f.properties.label ?? name,
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    group: String(f.properties.placeTypeGroup ?? ""),
  }));
  await supabase.from("geocode_cache").upsert({ query, result: out, created_at: new Date().toISOString() });
  return out;
}

export async function geocode(
  name: string,
  config: AppConfig,
  approx?: { lat: number; lon: number },
): Promise<GeoPlace | null> {
  const list = await candidates(name, config);
  const q = normalize(name);
  const rank = (c: Candidate) => {
    const label = normalize(c.label);
    const match = label === q ? 0 : label.startsWith(q) ? 1 : 2;
    const group = TYPE_GROUP_RANK.indexOf(c.group);
    return [match, group === -1 ? TYPE_GROUP_RANK.length : group];
  };
  if (approx) {
    // Candidates near the AI's estimate: best name match, then place type, then distance.
    const near = list
      .map((c) => ({ c, d: km(c, approx), r: rank(c) }))
      .filter((x) => x.d <= config.search.geocodeMatchKm)
      .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.d - b.d)[0];
    if (near) return { label: near.c.label, lat: near.c.lat, lon: near.c.lon };
    // The AI knows the place but the geocoder does not: trust its coordinates.
    return { label: name.trim(), lat: approx.lat, lon: approx.lon };
  }
  // Among names that match (exactly or as a prefix, e.g. "Pallas" → "Pallas-Yllästunturin
  // kansallispuisto"), the place type decides; exact names break ties.
  const best = [...list].sort((a, b) => {
    const [am, ag] = rank(a);
    const [bm, bg] = rank(b);
    return Number(am === 2) - Number(bm === 2) || ag - bg || am - bm;
  })[0];
  return best ? { label: best.label, lat: best.lat, lon: best.lon } : null;
}
