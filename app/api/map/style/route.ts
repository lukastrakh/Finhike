import { cacheLife } from "next/cache";
import { connection, type NextRequest } from "next/server";

import { mmlEndpoints } from "@/config/map-style";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getServerEnv } from "@/lib/env";
import { rewriteMmlStyle, type MapTheme } from "@/lib/map/mml-style";
import { tileCacheHeaders } from "@/lib/map/tile-response";
import { mmlFetch } from "@/lib/mml";

async function getStyle(maxZoom: number, theme: MapTheme): Promise<string> {
  "use cache";
  cacheLife("days");
  const res = await mmlFetch(mmlEndpoints.style);
  if (!res.ok) throw new Error(`MML style request failed: ${res.status}`);
  const style = rewriteMmlStyle(await res.json(), { maxZoom, theme });
  const json = JSON.stringify(style);
  // The MML style embeds the API key in its source URLs; we replace the
  // sources, but refuse to serve anything that still contains it.
  const key = getServerEnv().MML_API_KEY;
  if (key && json.includes(key)) throw new Error("Rewritten style still contains the MML API key");
  return json;
}

/**
 * MML background style (sources point at our tile and glyph proxies). Dark
 * (recoloured) by default; ?theme=light keeps MML's own colours.
 */
export async function GET(request: NextRequest) {
  await connection();
  const theme: MapTheme = request.nextUrl.searchParams.get("theme") === "light" ? "light" : "dark";
  const config = await getCachedAppConfig();
  const json = await getStyle(config.map.backgroundMaxZoom, theme);
  return new Response(json, {
    headers: { "Content-Type": "application/json", ...tileCacheHeaders(config.map.tileCache) },
  });
}
