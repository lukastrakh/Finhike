import type { NextRequest } from "next/server";

import { mmlEndpoints } from "@/config/map-style";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { MVT_CONTENT_TYPE, parseTile, tileCacheHeaders } from "@/lib/map/tile-response";
import { mmlFetch } from "@/lib/mml";

/** Proxy for MML background vector tiles (keeps the API key server-side). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/map/bg/[z]/[x]/[y]">) {
  const config = await getCachedAppConfig();
  const tile = parseTile(await ctx.params, { min: 0, max: config.map.backgroundMaxZoom });
  if (!tile) return new Response(null, { status: 404 });
  const upstream = await mmlFetch(mmlEndpoints.tile(tile.z, tile.x, tile.y));
  if (upstream.status === 404) return new Response(null, { status: 204, headers: tileCacheHeaders(config.map.tileCache) });
  if (!upstream.ok) return new Response(null, { status: 502 });
  return new Response(await upstream.arrayBuffer(), {
    headers: { "Content-Type": MVT_CONTENT_TYPE, ...tileCacheHeaders(config.map.tileCache) },
  });
}
