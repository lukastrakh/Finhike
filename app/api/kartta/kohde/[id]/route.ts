import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { placeCardSchema } from "@/lib/map/area";
import { createSupabasePublicClient } from "@/lib/supabase/public";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Place card data for /kartta: type, municipality, route, nearest parking, source. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/kartta/kohde/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const config = await getCachedAppConfig();
  const { data, error } = await createSupabasePublicClient().rpc("place_card", {
    p_id: id,
    p_route_within_m: config.map.cardRouteWithinM,
    p_municipality_within_m: config.map.municipalityWithinM,
  });
  if (error) return Response.json({ error: "failed" }, { status: 502 });
  if (data === null) return Response.json({ error: "not_found" }, { status: 404 });
  const parsed = placeCardSchema.safeParse(data);
  if (!parsed.success) return Response.json({ error: "failed" }, { status: 502 });
  return Response.json(parsed.data, { headers: { "Cache-Control": "public, max-age=3600" } });
}
