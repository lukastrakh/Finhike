import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Cheap existence checks for the proxy: a page that streams (Cache Components)
 * cannot change its status to 404 any more, so the proxy rewrites unknown
 * route, place and gear list addresses to the not-found page before rendering.
 */

export const PLACE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ROUTE_SLUG_PATTERN = /^[a-z0-9-]{1,120}$/;
export const GEAR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** First path prefix handled here and the table, column and pattern that identify the page. */
const targets = {
  kohteet: { table: "places", column: "id", pattern: PLACE_ID_PATTERN, extra: { status: "active" } },
  reitit: { table: "routes", column: "slug", pattern: ROUTE_SLUG_PATTERN, extra: {} },
  varustelista: { table: "gear_lists", column: "share_token", pattern: GEAR_TOKEN_PATTERN, extra: {} },
} as const;

export type ExistenceCheckedPrefix = keyof typeof targets;

export const existenceCheckedPrefixes = Object.keys(targets) as ExistenceCheckedPrefix[];

/** True when the page for this prefix and key exists. A database error counts as existing (the page then decides). */
export async function pageExists(prefix: ExistenceCheckedPrefix, key: string): Promise<boolean> {
  const target = targets[prefix];
  if (!target.pattern.test(key)) return false;
  const { count, error } = await createSupabaseAdminClient()
    .from(target.table)
    .select(target.column, { count: "exact", head: true })
    .match({ [target.column]: key, ...target.extra });
  if (error) return true;
  return (count ?? 0) > 0;
}
