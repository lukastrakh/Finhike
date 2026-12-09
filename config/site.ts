/**
 * Public base URL of the site, for canonical URLs, Open Graph, sitemap and
 * JSON-LD. Moving to finhike.fi is one change: NEXT_PUBLIC_SITE_URL. Without
 * it, Vercel's production domain is used, and locally http://localhost:3000.
 */
export function siteUrl(): URL {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return new URL(raw);
}

/** Absolute URL for a path on this site. */
export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl()).toString();
}

export const siteName = "Finhike";
export const ogLocale = "fi_FI";

/** Trip planning page: the search with results (the home search opens it). */
export const planPath = "/suunnittele";
