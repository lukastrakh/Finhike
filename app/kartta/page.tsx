import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { MapExplorer } from "@/components/map/map-explorer";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { pickSearchClientConfig } from "@/lib/search/client-config";
import { pageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("map");
  return pageMetadata({ title: t("metaTitle"), description: t("metaDescription"), path: "/kartta" });
}

async function MapWithConfig() {
  // Config overrides live in the database: read at request time (and cached),
  // so builds without secrets (CI) still produce the static shell.
  await connection();
  const config = await getCachedAppConfig();
  return <MapExplorer config={config.map} searchConfig={pickSearchClientConfig(config.search)} />;
}

async function MapFallback() {
  const t = await getTranslations("map");
  return (
    <div className="flex h-full items-center justify-center">
      <p role="status" className="border border-line bg-forest px-4 py-3 text-sm text-mist">
        {t("loading")}
      </p>
    </div>
  );
}

export default function MapPage() {
  return (
    <main id="sisalto" className="h-[calc(100dvh-var(--header-h)-var(--bottom-nav-h))] min-h-0">
      <Suspense fallback={<MapFallback />}>
        <MapWithConfig />
      </Suspense>
    </main>
  );
}
