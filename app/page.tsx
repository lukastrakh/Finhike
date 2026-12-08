import type { Metadata } from "next";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AutoGearList } from "@/components/home/auto-gear-list";
import { HowItWorks } from "@/components/home/how-it-works";
import { NearbyMap } from "@/components/map/nearby-map";
import { Photo } from "@/components/photo";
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
    <div className="mt-9 w-full max-w-[760px]">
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
    <p className="mt-8 max-w-[620px] text-mist">
      <span className="font-semibold text-snow">{t("routeCount", { count, formatted: format.number(count) })}</span> {t("routeCountText")}
    </p>
  );
}

async function NearbyWithConfig() {
  await connection();
  const config = await getCachedAppConfig();
  return <NearbyMap config={config.map} />;
}

/** How it works, a photo break and the gear list: hidden if the example is missing. */
async function ExampleSections() {
  const t = await getTranslations("photos");
  const tb = await getTranslations("home.breaks");
  const config = await getCachedAppConfig();
  const example = await getHomeExample(config.home.exampleKey);
  if (!example) return null;
  return (
    <>
      <HowItWorks example={example} config={config.home} />
      <PhotoBreak
        slug="tunturipolku-ruska"
        alt={t("tunturipolku-ruska")}
        title={tb("trailTitle")}
        text={tb("trailText")}
      />
      <AutoGearList example={example} config={config.home} />
    </>
  );
}

/**
 * Full-width photo between home sections (tall crop on phones), with an
 * optional heading in the lower-left corner. The shade sits only behind the
 * text; the rest of the photo keeps its own colours.
 */
function PhotoBreak({
  slug,
  alt,
  title,
  text,
  aspect = "aspect-[4/3] md:aspect-[21/9]",
}: {
  slug: "tunturipolku-ruska" | "talvinen-tunturi";
  alt: string;
  title?: string;
  text?: string;
  aspect?: string;
}) {
  const photo = (
    <Photo
      slug={slug}
      sources={[{ variant: "wide", media: "(min-width: 768px)" }, { variant: "tall" }]}
      sizes="100vw"
      alt={alt}
      className="photo-fade-y block"
      imgClassName={`block w-full object-cover ${aspect}`}
    />
  );
  if (!title) return photo;
  return (
    <div className="relative">
      {photo}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_120%_90%_at_0%_100%,color-mix(in_srgb,var(--color-night)_92%,transparent),color-mix(in_srgb,var(--color-night)_80%,transparent)_40%,transparent_80%)] md:bg-[radial-gradient(ellipse_80%_150%_at_0%_100%,color-mix(in_srgb,var(--color-night)_92%,transparent),color-mix(in_srgb,var(--color-night)_80%,transparent)_40%,color-mix(in_srgb,var(--color-night)_40%,transparent)_65%,transparent_85%)]"
      />
      <div className="absolute inset-x-0 bottom-[12%] md:bottom-[16%]">
        <div className="page-wrap">
          <h2 className="max-w-[16ch] font-heading text-[clamp(1.5rem,4.6vw,3.5rem)] font-extrabold leading-[1.05] text-snow [text-shadow:0_2px_16px_rgb(0_0_0/0.55)] md:max-w-[22ch]">
            {title}
          </h2>
          {text && (
            <p className="mt-2 text-base text-snow [text-shadow:0_1px_10px_rgb(0_0_0/0.6)] md:mt-3 md:text-lg">{text}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const tm = await getTranslations("metadata");
  const tp = await getTranslations("photos");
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
        <section id="haku" aria-labelledby="etusivu-otsikko" className="relative isolate scroll-mt-4">
          <div className="absolute inset-x-0 top-0 -z-10 h-[min(100svh,920px)] min-h-[640px]">
            <Photo
              slug="ruska-jarvi"
              priority
              sources={[{ variant: "wide", media: "(min-width: 768px)" }, { variant: "tall" }]}
              sizes="100vw"
              alt={tp("ruska-jarvi")}
              className="block h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
            {/* Just enough shade for the text; fades into the page at the bottom. */}
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-night/35 via-night/30 to-night" />
            <div aria-hidden="true" className="absolute inset-0 hidden bg-gradient-to-r from-night/55 to-transparent md:block" />
          </div>
          <div className="page-wrap flex min-h-[min(100svh,920px)] flex-col justify-end pb-16 pt-32 md:pb-24 md:pt-44">
            <h1
              id="etusivu-otsikko"
              className="max-w-[900px] font-heading text-[clamp(2.5rem,6.4vw,5.5rem)] font-extrabold uppercase leading-[0.98] tracking-[-0.01em] [text-shadow:0_2px_24px_rgba(0,0,0,0.35)]"
            >
              {t("title")}
            </h1>
            <p className="mt-6 max-w-[600px] text-lg leading-relaxed text-snow">{t("lead")}</p>
            <Suspense fallback={<SearchFallback />}>
              <SearchWithConfig />
            </Suspense>
            <Suspense fallback={<div className="mt-8 h-12" aria-hidden="true" />}>
              <RouteCount />
            </Suspense>
          </div>
        </section>

        <Suspense fallback={<div className="min-h-[1400px]" aria-hidden="true" />}>
          <ExampleSections />
        </Suspense>

        <section aria-labelledby="lahella" className="relative">
          <PhotoBreak
            slug="talvinen-tunturi"
            alt={tp("talvinen-tunturi")}
            title={t("breaks.packTitle")}
            aspect="aspect-[4/3] md:aspect-[3/1]"
          />
          <div className="page-wrap grid gap-8 py-16 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-14">
            <div>
              <h2 id="lahella" className="font-heading text-[clamp(1.5rem,3.2vw,2.25rem)] font-extrabold leading-[1.05]">
                {t("nearTitle")}
              </h2>
              <p className="mt-3 max-w-[420px] text-mist">{t("nearLead")}</p>
            </div>
            <Suspense fallback={<div className="h-[480px] bg-forest md:h-[580px]" aria-hidden="true" />}>
              <NearbyWithConfig />
            </Suspense>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
