import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";

import { absoluteUrl, planPath } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { createSupabasePublicClient } from "@/lib/supabase/public";

/**
 * Permanent pages only (SPEC "Hakukoneoptimointi"): home, trip planning, guide, about, map,
 * every active place and every official route. Generated routes expire and
 * are noindex, so they are left out. Rebuilt daily (the import runs weekly).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("days");
  cacheTag("sitemap");
  const config = await getCachedAppConfig();
  const supabase = createSupabasePublicClient();
  const pageSize = config.seo.sitemapPageSize;

  const pages: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl(planPath), changeFrequency: "monthly", priority: 0.9 },
    { url: absoluteUrl("/kartta"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteUrl("/opas"), changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteUrl("/tietoa"), changeFrequency: "monthly", priority: 0.5 },
  ];

  const places: MetadataRoute.Sitemap = [];
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from("places").select("id, updated_at").eq("status", "active").order("id").range(from, from + pageSize - 1);
    if (config.seo.sitemapExcludeCategories.length) {
      query = query.not("category", "in", `(${config.seo.sitemapExcludeCategories.join(",")})`);
    }
    const { data, error } = await query;
    if (error) throw new Error(`sitemap places: ${error.message}`);
    for (const p of data) places.push({ url: absoluteUrl(`/kohteet/${p.id}`), lastModified: p.updated_at, changeFrequency: "monthly", priority: 0.5 });
    if (data.length < pageSize) break;
  }

  const routes: MetadataRoute.Sitemap = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("routes")
      .select("slug")
      .eq("kind", "official")
      .not("slug", "is", null)
      .order("slug")
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`sitemap routes: ${error.message}`);
    for (const r of data) routes.push({ url: absoluteUrl(`/reitit/${r.slug}`), changeFrequency: "monthly", priority: 0.6 });
    if (data.length < pageSize) break;
  }

  return [...pages, ...routes, ...places];
}
