import type { Metadata } from "next";

import { ogLocale, siteName } from "@/config/site";
import { shareImageAlt, shareImageSize } from "@/lib/seo/share-image-meta";

/** The site-wide share images (app/opengraph-image.tsx, app/twitter-image.tsx). */
const ogImage = { url: "/opengraph-image", ...shareImageSize, alt: shareImageAlt };
const twitterImage = { url: "/twitter-image", ...shareImageSize, alt: shareImageAlt };

/**
 * Per-page metadata: title (the layout template adds "| Finhike"), Finnish
 * description, canonical URL and matching Open Graph / Twitter fields with
 * the site share image (a page's own openGraph replaces the inherited one).
 */
export function pageMetadata({
  title,
  description,
  path,
  noindex = false,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  type?: "website" | "article";
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName, locale: ogLocale, type, images: [ogImage] },
    twitter: { card: "summary_large_image", title, description, images: [twitterImage] },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}
