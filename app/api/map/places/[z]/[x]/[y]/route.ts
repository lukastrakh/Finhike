import type { NextRequest } from "next/server";

import { overnightCategories, placeCategories, type PlaceCategory } from "@/config/place-types";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import {
  byteaToBuffer,
  MVT_CONTENT_TYPE,
  parseTile,
  tileCacheHeaders,
} from "@/lib/map/tile-response";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/** Tile units per screen pixel: MVT extent 4096 over a 512 px tile. */
const UNITS_PER_PX = 4096 / 512;

/**
 * Places as a vector tile: overnight places from map.overnightMinZoom, others
 * from map.otherMinZoom; dense groups clustered below map.clusterMaxZoom.
 * ?c=lean_to,kota,… selects categories (the map sorts them so URLs cache well).
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/map/places/[z]/[x]/[y]">) {
  const config = await getCachedAppConfig();
  const tile = parseTile(await ctx.params, { min: 0, max: config.map.maxZoom });
  if (!tile) return new Response(null, { status: 404 });

  const requested = (req.nextUrl.searchParams.get("c") ?? "").split(",");
  const categories = placeCategories.filter((c: PlaceCategory) => requested.includes(c));
  const headers = { "Content-Type": MVT_CONTENT_TYPE, ...tileCacheHeaders(config.map.tileCache) };
  const minZoom = Math.min(config.map.overnightMinZoom, config.map.otherMinZoom);
  if (categories.length === 0 || tile.z < minZoom) return new Response(null, { status: 204, headers });

  const { data, error } = await createSupabasePublicClient().rpc("places_tile", {
    p_z: tile.z,
    p_x: tile.x,
    p_y: tile.y,
    p_categories: categories,
    p_overnight_categories: overnightCategories,
    p_overnight_min_zoom: config.map.overnightMinZoom,
    p_other_min_zoom: config.map.otherMinZoom,
    p_cluster_max_zoom: config.map.clusterMaxZoom,
    p_cluster_radius: config.map.clusterRadiusPx * UNITS_PER_PX,
    p_cluster_min_points: config.map.clusterMinPoints,
  });
  if (error) return new Response(null, { status: 502 });
  const body = byteaToBuffer(data);
  if (body.length === 0) return new Response(null, { status: 204, headers });
  return new Response(new Uint8Array(body), { headers });
}
