import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SiteFooter } from "@/components/site-footer";
import { HomeSearch } from "@/components/search/home-search";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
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

export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <>
      <main id="sisalto" className="relative flex flex-1 flex-col overflow-hidden">
        <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
        <div className="relative mx-auto flex w-full max-w-[1200px] flex-1 flex-col items-center px-6 pb-24 pt-20 text-center md:pt-28">
          <p className="eyebrow mb-7 text-aurora">{t("eyebrow")}</p>
          <h1 className="max-w-[980px] font-heading text-[clamp(2.5rem,6.4vw,5.5rem)] font-extrabold uppercase leading-[0.98] tracking-[-0.01em]">
            {t("title")}
          </h1>
          <p className="mt-7 max-w-[620px] text-lg leading-relaxed text-mist">{t("lead")}</p>
          <Suspense fallback={<SearchFallback />}>
            <SearchWithConfig />
          </Suspense>
          <Link href="/kartta" className="mt-10 text-sm font-medium text-mist underline-offset-4 hover:text-snow hover:underline">
            {t("openMap")}
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
