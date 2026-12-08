import "server-only";

import type { AppConfig } from "@/config/app-config";
import { normalizeParams, paramsHash, routeSearchSchema } from "@/lib/routes/params";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type RouteSearchResult = {
  paramsHash: string;
  routeIds: string[];
  timedOut: boolean;
  cached: boolean;
};

/**
 * Generated multi-day routes for a search (SPEC "Reittien kokoamisalgoritmi").
 * The same search within routing.generatedRouteCacheDays returns the stored
 * routes (route_searches); otherwise the Postgres builder runs
 * (public.search_routes) and stores up to routing.maxResults routes.
 */
export async function searchRoutes(input: unknown, config: AppConfig): Promise<RouteSearchResult> {
  const params = normalizeParams(routeSearchSchema(config).parse(input));
  const hash = paramsHash(params, config);
  const supabase = createSupabaseAdminClient();

  const { data: cached, error: cacheError } = await supabase
    .from("route_searches")
    .select("route_ids, timed_out")
    .eq("params_hash", hash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (cacheError) throw new Error(`route_searches: ${cacheError.message}`);
  if (cached) {
    return { paramsHash: hash, routeIds: cached.route_ids, timedOut: cached.timed_out, cached: true };
  }

  const { data, error } = await supabase.rpc("search_routes", {
    p_params: params,
    p_params_hash: hash,
    p_cfg: config,
  });
  if (error) throw new Error(`search_routes: ${error.message}`);
  const result = data as { route_ids: string[]; timed_out: boolean };
  return { paramsHash: hash, routeIds: result.route_ids, timedOut: result.timed_out, cached: false };
}
