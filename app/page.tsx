import type { Metadata } from "next";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import Link from "next/link";

import { ExamplePlan } from "@/components/home/example-plan";
import { ExploreFinland } from "@/components/home/explore-finland";
import { NearbyMap } from "@/components/map/nearby-map";
import { Photo } from "@/components/photo";
import { SiteFooter } from "@/components/site-footer";
import { HomeSearch } from "@/components/search/home-search";
import { JsonLd } from "@/components/seo/json-ld";
import { firstTripTopics } from "@/config/navigation";
import { absoluteUrl, planPath, siteName } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getHomeExample } from "@/lib/home/example";
import { getOfficialRouteCount } from "@/lib/routes/count";
import { pickSearchClientConfig } from "@/lib/search/client-config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");
  return {
    title: { absolute: t("title") },
    alternates: { canonical: "/" },
    openGraph: {
      url: "/",
      title: t("title"),
      description: t("description"),
      siteName,
      type: "website",
    },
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

const HERO_TICKS = ["days", "nights", "gear"] as const;

/** What a plan includes: three points with ember ticks under the search. */
async function HeroTicks() {
  const t = await getTranslations("home.ticks");
  return (
    <ul className="mt-5 flex max-w-[760px] flex-col gap-2 text-sm text-snow md:flex-row md:flex-wrap md:gap-x-6">
      {HERO_TICKS.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4 shrink-0 text-accent"
          >
            <path
              d="M2.5 8.5 6.5 12.5 13.5 3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.25"
              strokeLinecap="square"
            />
          </svg>
          {t(k)}
        </li>
      ))}
    </ul>
  );
}

async function RouteCount() {
  const t = await getTranslations("home");
  const format = await getFormatter();
  const count = await getOfficialRouteCount();
  if (count == null) return null;
  return (
    <p className="mt-8 max-w-[620px] text-mist">
      <span className="font-semibold text-snow">
        {t("routeCount", { count, formatted: format.number(count) })}
      </span>{" "}
      {t("routeCountText")}
    </p>
  );
}

async function NearbyWithConfig() {
  await connection();
  const config = await getCachedAppConfig();
  return <NearbyMap config={config.map} />;
}

/** The example plan and the trail photo: hidden if the example is missing. */
async function ExampleSections() {
  const t = await getTranslations("photos");
  const tb = await getTranslations("home.breaks");
  const config = await getCachedAppConfig();
  const example = await getHomeExample(config.home.exampleKey);
  if (!example) return null;
  return (
    <>
      <div className="theme-light">
        <ExamplePlan example={example} config={config.home} />
      </div>
      <PhotoBreak
        slug="tunturipolku-ruska"
        alt={t("tunturipolku-ruska")}
        title={tb("trailTitle")}
        text={tb("trailText")}
      />
    </>
  );
}

/**
 * Photo between home sections at full width (tall crop on phones), darkened
 * evenly, with a large centred heading.
 */
function PhotoBreak({
  slug,
  alt,
  title,
  text,
}: {
  slug: "tunturipolku-ruska";
  alt: string;
  title: string;
  text?: string;
}) {
  const shadow = "[text-shadow:0_1px_8px_rgb(0_0_0/0.45)]";
  return (
    <div className="theme-dark relative">
      <Photo
        slug={slug}
        sources={[
          { variant: "wide", media: "(min-width: 768px)" },
          { variant: "tall" },
        ]}
        sizes="100vw"
        alt={alt}
        className="block"
        imgClassName="block aspect-[4/3] w-full object-cover md:aspect-[21/9]"
      />
      {/* Even shade over the whole photo (no gradient) so the centred text reads. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-night/50"
      />
      <div className="page-wrap absolute inset-0 flex flex-col items-center justify-center text-center">
        <h2
          className={`max-w-[900px] font-heading text-[clamp(1.75rem,4.4vw,4rem)] font-extrabold leading-[1.05] text-snow ${shadow}`}
        >
          {title}
        </h2>
        {text && (
          <p
            className={`mt-3 text-xl font-medium text-snow md:mt-5 md:text-3xl ${shadow}`}
          >
            {text}
          </p>
        )}
      </div>
    </div>
  );
}

/** "Ensimmäinen retki?": the campfire (flames only) next to links to three guide sections. */
async function FirstTrip() {
  const t = await getTranslations("home.firstTrip");
  const tg = await getTranslations("guide.topics");
  const tp = await getTranslations("photos");
  return (
    <section
      aria-labelledby="ensimmainen-retki"
      className="page-wrap py-8 md:py-12"
    >
      <div className="grid gap-8 md:grid-cols-2 md:gap-14">
        <div className="relative aspect-[4/3] md:aspect-auto md:min-h-full">
          <Photo
            slug="nuotio-liekit"
            sources={[{ variant: "tall" }]}
            sizes="(min-width: 768px) 50vw, 100vw"
            alt={tp("nuotio-liekit")}
            className="absolute inset-0 block h-full w-full"
            imgClassName="h-full w-full object-cover object-bottom"
          />
        </div>
        <div className="md:py-6">
          <h2
            id="ensimmainen-retki"
            className="font-heading text-[clamp(1.5rem,3.2vw,2.25rem)] font-extrabold leading-[1.05]"
          >
            {t("title")}
          </h2>
          <p className="mt-3 max-w-[460px] text-mist">{t("lead")}</p>
          <ul className="mt-8 border-t border-line">
            {firstTripTopics.map((id) => (
              <li key={id} className="border-b border-line">
                <Link
                  href={`/opas#${id}`}
                  className="group flex min-h-16 items-center justify-between gap-4 px-2 font-semibold text-snow transition-colors hover:bg-forest hover:text-accent focus-visible:bg-forest focus-visible:text-accent"
                >
                  {tg(`${id}.title`)}
                  <span
                    aria-hidden="true"
                    className="text-accent transition-transform group-hover:translate-x-1 group-focus-visible:translate-x-1 motion-reduce:transition-none"
                  >
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

async function ExploreWithConfig() {
  const config = await getCachedAppConfig();
  return <ExploreFinland config={config.home} />;
}

/** Closing call to plan a trip: dark, with the aurora glow (the only one outside the header). */
async function NextTrip() {
  const t = await getTranslations("home.next");
  return (
    <section
      aria-labelledby="minne-seuraavaksi"
      className="theme-dark relative overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="aurora-glow pointer-events-none absolute inset-0"
      />
      <div className="relative page-wrap py-20 md:py-28">
        <h2
          id="minne-seuraavaksi"
          className="font-heading text-[clamp(1.6rem,3.6vw,2.75rem)] font-extrabold leading-[1.04]"
        >
          {t("title")}
        </h2>
        <p className="mt-4 max-w-[560px] text-lg leading-relaxed text-mist">
          {t("lead")}
        </p>
        <Link
          href={planPath}
          className="mt-8 inline-flex min-h-14 items-center bg-ember px-8 font-semibold text-ink hover:bg-snow hover:text-night"
        >
          {t("cta")}
        </Link>
      </div>
    </section>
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
            target: {
              "@type": "EntryPoint",
              urlTemplate: `${absoluteUrl(planPath)}?q={search_term_string}`,
            },
            "query-input": "required name=search_term_string",
          },
        }}
      />
      <main id="sisalto" className="flex flex-1 flex-col overflow-hidden">
        <section
          id="haku"
          aria-labelledby="etusivu-otsikko"
          className="relative isolate scroll-mt-4"
        >
          <div data-nav-overlay className="absolute inset-x-0 top-0 -z-10 h-[min(100svh,920px)] min-h-[640px]">
            <Photo
              slug="ruska-jarvi"
              priority
              sources={[
                { variant: "wide", media: "(min-width: 768px)" },
                { variant: "tall" },
              ]}
              sizes="100vw"
              alt={tp("ruska-jarvi")}
              className="block h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
            {/* Just enough shade for the text; fades into the page at the bottom. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-night/35 via-night/30 to-night"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 hidden bg-gradient-to-r from-night/55 to-transparent md:block"
            />
          </div>
          <div className="page-wrap flex min-h-[min(100svh,920px)] flex-col justify-end pb-16 pt-32 md:pb-24 md:pt-44">
            <h1
              id="etusivu-otsikko"
              className="max-w-[900px] font-heading text-[clamp(2.5rem,6.4vw,5.5rem)] font-extrabold uppercase leading-[0.98] tracking-[-0.01em] [text-shadow:0_2px_24px_rgba(0,0,0,0.35)]"
            >
              {t("title")}
            </h1>
            <p className="mt-6 max-w-[600px] text-lg leading-relaxed text-snow">
              {t("lead")}
            </p>
            <Suspense fallback={<SearchFallback />}>
              <SearchWithConfig />
            </Suspense>
            <HeroTicks />
            <Suspense
              fallback={<div className="mt-8 h-12" aria-hidden="true" />}
            >
              <RouteCount />
            </Suspense>
          </div>
        </section>

        <Suspense
          fallback={<div className="min-h-[1400px]" aria-hidden="true" />}
        >
          <ExampleSections />
        </Suspense>

        <div className="theme-light">
          <section
            aria-labelledby="lahella"
            className="page-wrap py-16 md:py-20"
          >
            <h2
              id="lahella"
              className="font-heading text-[clamp(1.5rem,3.2vw,2.25rem)] font-extrabold leading-[1.05]"
            >
              {t("nearTitle")}
            </h2>
            <p className="mt-3 max-w-[560px] text-mist">{t("nearLead")}</p>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div
                    className="h-[480px] bg-forest md:h-[620px]"
                    aria-hidden="true"
                  />
                }
              >
                <NearbyWithConfig />
              </Suspense>
            </div>
          </section>

          <FirstTrip />
          <Suspense fallback={null}>
            <ExploreWithConfig />
          </Suspense>
        </div>
        <NextTrip />
      </main>
      <SiteFooter />
    </>
  );
}
