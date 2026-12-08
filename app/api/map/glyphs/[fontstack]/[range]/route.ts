import type { NextRequest } from "next/server";

import { mmlEndpoints } from "@/config/map-style";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { tileCacheHeaders } from "@/lib/map/tile-response";
import { mmlFetch } from "@/lib/mml";

const FONTSTACK = /^[A-Za-z0-9 ,-]{1,100}$/;
const RANGE = /^\d{1,5}-\d{1,5}$/;

/** Proxy for MML label glyphs (font ranges as protobuf). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/map/glyphs/[fontstack]/[range]">) {
  const { fontstack, range } = await ctx.params;
  const name = decodeURIComponent(fontstack);
  const rangeName = range.replace(/\.pbf$/, "");
  if (!FONTSTACK.test(name) || !RANGE.test(rangeName)) return new Response(null, { status: 404 });
  const config = await getCachedAppConfig();
  // MapLibre may ask for a comma-separated stack; MML serves single fonts.
  const upstream = await mmlFetch(mmlEndpoints.glyphs(name.split(",")[0].trim(), rangeName));
  if (!upstream.ok) return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  return new Response(await upstream.arrayBuffer(), {
    headers: { "Content-Type": "application/x-protobuf", ...tileCacheHeaders(config.map.tileCache) },
  });
}
