import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/site-footer";
import { planPath } from "@/config/site";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notFound");
  return { title: t("title") };
}

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <>
      <main id="sisalto" className="theme-light flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 py-24">
          <h1 className="font-heading text-3xl font-extrabold uppercase">{t("title")}</h1>
          <p className="mt-4 text-mist">{t("text")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center bg-ember px-5 text-sm font-semibold text-ink hover:bg-snow hover:text-night"
            >
              {t("toHome")}
            </Link>
            <Link
              href={planPath}
              className="inline-flex min-h-11 items-center border border-line-strong px-5 text-sm text-snow hover:border-snow"
            >
              {t("toSearch")}
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
