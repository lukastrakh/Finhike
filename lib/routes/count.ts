import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { createSupabasePublicClient } from "@/lib/supabase/public";

/**
 * Number of official (Lipas) routes for the home page. Generated routes are
 * search results that expire, so they are not counted. Changes weekly with
 * the import; null if the count fails (the figure is then hidden).
 */
export async function getOfficialRouteCount(): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("routes");
  const { count, error } = await createSupabasePublicClient()
    .from("routes")
    .select("id", { count: "exact", head: true })
    .eq("kind", "official");
  if (error) {
    console.error("route count:", error.message);
    return null;
  }
  return count;
}
