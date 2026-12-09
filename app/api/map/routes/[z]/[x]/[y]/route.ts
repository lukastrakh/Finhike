import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import {
  byteaToBuffer,
  MVT_CONTENT_TYPE,
  parseTile,
  tileCacheHeaders,
} from "@/lib/map/tile-response";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/** Marked routes (Lipas official routes and OSM route relations) as a vector tile, from map.routesMinZoom on. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/map/routes/[z]/[x]/[y]">) {
  const config = await getCachedAppConfig();
  const tile = parseTile(await ctx.params, { min: config.map.routesMinZoom, max: config.map.maxZoom });
  if (!tile) return new Response(null, { status: 404 });
  const headers = { "Content-Type": MVT_CONTENT_TYPE, ...tileCacheHeaders(config.map.tileCache) };

  const { data, error } = await createSupabasePublicClient().rpc("routes_tile", {
    p_z: tile.z,
    p_x: tile.x,
    p_y: tile.y,
    p_simplify_px: config.map.routesSimplifyPx,
  });
  if (error) return new Response(null, { status: 502 });
  const body = byteaToBuffer(data);
  if (body.length === 0) return new Response(null, { status: 204, headers });
  return new Response(new Uint8Array(body), { headers });
}
