import type { MetadataRoute } from "next";

import { absoluteUrl, siteUrl } from "@/config/site";

/** Index permanent pages only: APIs, shared gear lists and placeholders stay out (they are also noindex). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/varustelista/"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: siteUrl().origin,
  };
}
