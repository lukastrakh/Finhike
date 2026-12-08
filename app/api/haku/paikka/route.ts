import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { geocode } from "@/lib/search/geocode";

/** Place name typed in the filters → coordinates (MML geocoder, cached). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const config = await getCachedAppConfig();
  if (!q || q.length > config.search.queryMaxChars) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    const place = await geocode(q, config);
    if (!place) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(place, { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (err) {
    console.error("geocoding failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "geocoding_failed" }, { status: 502 });
  }
}
