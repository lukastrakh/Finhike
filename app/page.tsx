import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { NearbyMap } from "@/components/map/nearby-map";
import { SiteFooter } from "@/components/site-footer";
import { HomeSearch } from "@/components/search/home-search";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { getOfficialRouteCount } from "@/lib/routes/count";
import { pickSearchClientConfig } from "@/lib/search/client-config";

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
      <span className="font-heading text-[clamp(2.75rem,7vw,5rem)] font-extrabold leading-none tabular-nums text-ember">{format.number(count)}</span>
      <span className="mt-2 font-heading text-base font-extrabold uppercase tracking-[0.12em] text-snow">{t("routeCountLabel", { count })}</span>
      <span className="mt-1 text-sm text-mist">{t("routeCountText")}</span>
    </p>
  );
}

async function NearbyWithConfig() {
  await connection();
  const config = await getCachedAppConfig();
  return <NearbyMap config={config.map} />;
}

type Step = { title: string; text: string };

export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <>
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

        <section aria-labelledby="miten" className="relative border-t border-line">
          <div className="page-wrap py-16 md:py-20">
            <h2 id="miten" className="font-heading text-[clamp(1.5rem,3.5vw,2.5rem)] font-extrabold uppercase leading-[1.02]">
              {t("howTitle")}
            </h2>
            <ol className="mt-8 grid gap-px border border-line bg-line md:grid-cols-3">
              {(t.raw("howSteps") as Step[]).map((step, i) => (
                <li key={i} className="flex flex-col bg-forest p-6 md:p-8">
                  <span aria-hidden="true" className="font-heading text-4xl font-extrabold text-ember">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-4 font-heading text-base font-extrabold uppercase leading-snug tracking-wide">{step.title}</h3>
                  <p className="mt-3 leading-relaxed text-mist">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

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
