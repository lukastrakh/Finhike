import type { Metadata } from "next";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AutoGearList } from "@/components/home/auto-gear-list";
import { HowItWorks } from "@/components/home/how-it-works";
import { NearbyMap } from "@/components/map/nearby-map";
import { SiteFooter } from "@/components/site-footer";
import { HomeSearch } from "@/components/search/home-search";
import { JsonLd } from "@/components/seo/json-ld";
import { absoluteUrl, siteName } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getHomeExample } from "@/lib/home/example";
import { getOfficialRouteCount } from "@/lib/routes/count";
import { pickSearchClientConfig } from "@/lib/search/client-config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return {
    title: { absolute: t("title") },
    alternates: { canonical: "/" },
    openGraph: { url: "/", title: t("title"), description: t("description"), siteName, type: "website" },
  };
}

async function SearchWithConfig() {
  // Config overrides live in the database: read at request time (cached).
  await connection();
  const config = await getCachedAppConfig();
  return <HomeSearch config={pickSearchClientConfig(config.search)} />;
}

async function SearchFallback() {
  const t = await getTranslations("search");
  return (
    <div className="mx-auto mt-10 w-full max-w-[760px]">
      <div className="flex min-h-16 items-center border border-line-strong bg-night/80 px-6 text-left text-lg text-stone">
        {t("placeholder")}
      </div>
    </div>
  );
}

async function RouteCount() {
  const t = await getTranslations("home");
  const format = await getFormatter();
  const count = await getOfficialRouteCount();
  if (count == null) return null;
  return (
    <p className="mt-14 flex flex-col items-center">
      <span className="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-1">
        <span className="font-heading text-[clamp(2.75rem,7vw,5rem)] font-extrabold leading-none tabular-nums text-ember">{format.number(count)}</span>
        <span className="font-heading text-[clamp(1.25rem,2.6vw,2rem)] font-extrabold leading-tight text-snow">{t("routeCountLabel", { count })}</span>
      </span>
      <span className="mt-3 max-w-[520px] text-mist">{t("routeCountText")}</span>
    </p>
  );
}

async function NearbyWithConfig() {
  await connection();
  const config = await getCachedAppConfig();
  return <NearbyMap config={config.map} />;
}

/** "Miten se toimii" and "Automaattinen varustelista": hidden if the example is missing. */
async function ExampleSections() {
  const config = await getCachedAppConfig();
  const example = await getHomeExample(config.home.exampleKey);
  if (!example) return null;
  return (
    <>
      <HowItWorks example={example} config={config.home} />
      <AutoGearList example={example} config={config.home} />
    </>
  );
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const tm = await getTranslations("metadata");
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: siteName,
          url: absoluteUrl("/"),
          inLanguage: "fi",
          description: tm("websiteDescription"),
          potentialAction: {
            "@type": "SearchAction",
            target: { "@type": "EntryPoint", urlTemplate: `${absoluteUrl("/")}?q={search_term_string}` },
            "query-input": "required name=search_term_string",
          },
        }}
      />
      <main id="sisalto" className="flex flex-1 flex-col overflow-hidden">
        <div className="relative">
          <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
          <div id="haku" className="relative page-wrap flex flex-col items-center scroll-mt-4 pb-20 pt-20 text-center md:pt-28">
            <p className="eyebrow mb-7 text-aurora">{t("eyebrow")}</p>
            <h1 className="max-w-[980px] font-heading text-[clamp(2.5rem,6.4vw,5.5rem)] font-extrabold uppercase leading-[0.98] tracking-[-0.01em]">
              {t("title")}
            </h1>
            <p className="mt-7 max-w-[620px] text-lg leading-relaxed text-mist">{t("lead")}</p>
            <Suspense fallback={<SearchFallback />}>
              <SearchWithConfig />
            </Suspense>
            <Suspense fallback={<div className="mt-14 h-28" aria-hidden="true" />}>
              <RouteCount />
            </Suspense>
          </div>
        </div>

        <Suspense fallback={<div className="min-h-[1400px]" aria-hidden="true" />}>
          <ExampleSections />
        </Suspense>

        <section aria-labelledby="lahella" className="relative border-t border-line">
          <div className="page-wrap py-16 md:py-20">
            <h2 id="lahella" className="font-heading text-[clamp(1.5rem,3.5vw,2.5rem)] font-extrabold uppercase leading-[1.02]">
              {t("nearTitle")}
            </h2>
            <p className="mt-3 max-w-[620px] text-mist">{t("nearLead")}</p>
            <div className="mt-8">
              <Suspense fallback={<div className="h-[480px] border border-line bg-forest md:h-[580px]" aria-hidden="true" />}>
                <NearbyWithConfig />
              </Suspense>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
