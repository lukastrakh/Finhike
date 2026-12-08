import { cacheLife } from "next/cache";
import { connection } from "next/server";

import { mmlEndpoints } from "@/config/map-style";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getServerEnv } from "@/lib/env";
import { darkenMmlStyle } from "@/lib/map/dark-style";
import { tileCacheHeaders } from "@/lib/map/tile-response";
import { mmlFetch } from "@/lib/mml";

async function getDarkStyle(maxZoom: number): Promise<string> {
  "use cache";
  cacheLife("days");
  const res = await mmlFetch(mmlEndpoints.style);
  if (!res.ok) throw new Error(`MML style request failed: ${res.status}`);
  const style = darkenMmlStyle(await res.json(), { maxZoom });
  const json = JSON.stringify(style);
  // The MML style embeds the API key in its source URLs; we replace the
  // sources, but refuse to serve anything that still contains it.
  const key = getServerEnv().MML_API_KEY;
  if (key && json.includes(key)) throw new Error("Rewritten style still contains the MML API key");
  return json;
}

/** Dark MML background style (sources point at our tile and glyph proxies). */
export async function GET() {
  await connection();
  const config = await getCachedAppConfig();
  const json = await getDarkStyle(config.map.backgroundMaxZoom);
  return new Response(json, {
    headers: { "Content-Type": "application/json", ...tileCacheHeaders(config.map.tileCache) },
  });
}
