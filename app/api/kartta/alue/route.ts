import type { NextRequest } from "next/server";

import { placeCategories, type PlaceCategory } from "@/config/place-types";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { areaPlacesSchema } from "@/lib/map/area";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/**
 * Places in the visible map area, nearest to the centre first (/kartta list).
 * ?b=west,south,east,north&c=lean_to,kota,… ; the centre is the box centre.
 */
export async function GET(req: NextRequest) {
  const config = await getCachedAppConfig();
  const box = (req.nextUrl.searchParams.get("b") ?? "").split(",").map(Number);
  const requested = (req.nextUrl.searchParams.get("c") ?? "").split(",");
  const categories = placeCategories.filter((c: PlaceCategory) => requested.includes(c));
  const [west, south, east, north] = box;
  const [bw, bs, be, bn] = config.map.maxBounds;
  const valid =
    box.length === 4 &&
    box.every(Number.isFinite) &&
    west < east &&
    south < north &&
    west >= bw &&
    east <= be &&
    south >= bs &&
    north <= bn;
  if (!valid) return Response.json({ error: "bad_request" }, { status: 400 });
  if (categories.length === 0) return Response.json({ total: 0, items: [] });

  const { data, error } = await createSupabasePublicClient().rpc("places_in_view", {
    p_west: west,
    p_south: south,
    p_east: east,
    p_north: north,
    p_center_lon: (west + east) / 2,
    p_center_lat: (south + north) / 2,
    p_categories: categories,
    p_limit: config.map.listLimit,
    p_municipality_within_m: config.map.municipalityWithinM,
  });
  if (error) return Response.json({ error: "failed" }, { status: 502 });
  const parsed = areaPlacesSchema.safeParse(data);
  if (!parsed.success) return Response.json({ error: "failed" }, { status: 502 });
  return Response.json(parsed.data, { headers: { "Cache-Control": "public, max-age=300" } });
}
