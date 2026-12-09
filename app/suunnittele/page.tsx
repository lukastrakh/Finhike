import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { Photo } from "@/components/photo";
import { PlanExamples } from "@/components/search/plan-examples";
import { PlanSearch } from "@/components/search/plan-search";
import { SiteFooter } from "@/components/site-footer";
import { planPath } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { pickSearchClientConfig } from "@/lib/search/client-config";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * Trip planning (/suunnittele): a photo banner under the transparent nav,
 * the trip search with filter menus, and either three example plans or the
 * results. The home search and the nav button lead here; old home search
 * URLs redirect here (proxy.ts). Pages with search parameters are noindex
 * (proxy.ts), the bare page is in the sitemap.
 */

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("plan");
  return pageMetadata({ title: t("metaTitle"), description: t("metaDescription"), path: planPath });
}

async function PlanWithConfig() {
  // Config overrides live in the database: read at request time (cached).
  await connection();
  const config = await getCachedAppConfig();
  return <PlanSearch config={pickSearchClientConfig(config.search)} examples={<PlanExamples config={config.home} />} />;
}

/** Full-width photo from the top of the page (under the nav), heading at the bottom left. */
async function Banner() {
  const t = await getTranslations("plan");
  const tp = await getTranslations("photos");
  return (
    <header className="theme-dark relative h-[300px] overflow-hidden md:h-[440px]">
      <div data-nav-overlay className="absolute inset-0">
        <Photo
          slug="vuoret-vuono"
          priority
          sources={[{ variant: "wide", media: "(min-width: 768px)" }, { variant: "tall" }]}
          sizes="100vw"
          alt={tp("vuoret-vuono")}
          className="block h-full w-full"
          imgClassName="h-full w-full object-cover object-[50%_40%]"
        />
      </div>
      {/* Shade only behind the text: soft from the bottom left corner (phones: from the bottom), the rest of the photo as it is. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_top,rgb(10_15_13/0.88)_0%,rgb(10_15_13/0.7)_45%,rgb(10_15_13/0)_90%)] md:bg-[radial-gradient(ellipse_55%_90%_at_0%_100%,rgb(10_15_13/0.8)_0%,rgb(10_15_13/0.5)_45%,rgb(10_15_13/0)_100%)]"
      />
      <div className="page-wrap relative flex h-full flex-col justify-end pb-7 md:pb-11">
        <h1 className="font-heading text-[clamp(2rem,5vw,4rem)] font-extrabold uppercase leading-[1] text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.4)]">
          {t("title")}
        </h1>
        <p className="mt-3 max-w-[560px] text-base leading-relaxed text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.5)] md:mt-4 md:text-lg">
          {t("lead")}
        </p>
      </div>
    </header>
  );
}

export default async function PlanPage() {
  return (
    <>
      <main id="sisalto" className="theme-light flex-1">
        <Banner />
        <div className="page-wrap py-8 md:py-10">
          <Suspense fallback={<div className="min-h-[420px]" aria-hidden="true" />}>
            <PlanWithConfig />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
