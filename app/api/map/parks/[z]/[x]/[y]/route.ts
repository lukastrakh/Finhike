import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { byteaToBuffer, MVT_CONTENT_TYPE, parseTile, tileCacheHeaders } from "@/lib/map/tile-response";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/** National parks as a vector tile (layers "parks" and "park_labels"), from map.parksMinZoom on. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/map/parks/[z]/[x]/[y]">) {
  const config = await getCachedAppConfig();
  const tile = parseTile(await ctx.params, { min: config.map.parksMinZoom, max: config.map.maxZoom });
  if (!tile) return new Response(null, { status: 404 });
  const headers = { "Content-Type": MVT_CONTENT_TYPE, ...tileCacheHeaders(config.map.tileCache) };

  const { data, error } = await createSupabasePublicClient().rpc("parks_tile", {
    p_z: tile.z,
    p_x: tile.x,
    p_y: tile.y,
    p_simplify_px: config.map.parksSimplifyPx,
  });
  if (error) return new Response(null, { status: 502 });
  const body = byteaToBuffer(data);
  if (body.length === 0) return new Response(null, { status: 204, headers });
  return new Response(new Uint8Array(body), { headers });
}
