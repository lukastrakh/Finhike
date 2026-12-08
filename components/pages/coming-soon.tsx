import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/site-footer";
import type { ComingSoonPage } from "@/config/navigation";
import { pageMetadata } from "@/lib/seo/metadata";

export async function comingSoonMetadata(page: ComingSoonPage): Promise<Metadata> {
  const t = await getTranslations("comingSoon");
  return pageMetadata({
    title: t("metaTitle", { page: t(`pages.${page}.title`) }),
    description: t(`pages.${page}.text`),
    path: `/${page}`,
    noindex: true,
  });
}

/** Placeholder for pages that come later (accounts in phase 2, legal pages before launch). */
export async function ComingSoon({ page }: { page: ComingSoonPage }) {
  const t = await getTranslations("comingSoon");
  return (
    <>
      <main id="sisalto" className="relative flex flex-1 flex-col overflow-hidden">
        <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
        <div className="relative page-wrap flex flex-1 flex-col justify-center py-20 md:py-28">
          <p className="eyebrow text-aurora">{t("eyebrow")}</p>
          <h1 className="mt-4 max-w-[900px] font-heading text-[clamp(2rem,5vw,4rem)] font-extrabold uppercase leading-[1.02]">
            {t(`pages.${page}.title`)}
          </h1>
          <p className="mt-6 max-w-[620px] text-lg leading-relaxed text-mist">{t(`pages.${page}.text`)}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/" className="inline-flex min-h-12 items-center bg-ember px-6 font-heading text-sm font-extrabold uppercase tracking-wide text-ink hover:bg-snow">
              {t("toSearch")}
            </Link>
            <Link href="/kartta" className="inline-flex min-h-12 items-center border border-line-strong px-6 text-sm font-medium text-snow hover:border-snow">
              {t("toMap")}
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
