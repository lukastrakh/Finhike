import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { HeaderScrollState } from "@/components/nav/header-scroll-state";
import { LoginLink, MainNav } from "@/components/nav/main-nav";

/** Brand mark from the sketch: outlined mountain with an ember trail. */
function BrandMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M2 25 L14 3 L26 25 Z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M14 13 L19 25 H9 Z" fill="var(--color-ember)" />
    </svg>
  );
}

export async function SiteHeader() {
  const t = await getTranslations("site");
  return (
    // On pages with a top photo (data-nav-overlay) the header floats over it,
    // transparent, until the photo has scrolled past (globals.css, .site-header).
    <header className="site-header relative z-30 h-[var(--header-h)] shrink-0 border-b border-line bg-night aurora-glow-band print:hidden">
      <HeaderScrollState />
      <a
        href="#sisalto"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:bg-snow focus:px-4 focus:py-2 focus:text-night"
      >
        {t("skipToContent")}
      </a>
      <div className="page-wrap relative flex h-full items-center justify-between gap-6 lg:justify-start lg:gap-8">
        <Link href="/" className="flex shrink-0 items-center gap-3 text-snow no-underline over-photo:text-white" aria-label={t("home")}>
          <BrandMark />
          <span className="font-heading text-base font-extrabold tracking-[0.08em]">{t("brand")}</span>
        </Link>
        <MainNav />
        <div className="lg:hidden">
          <LoginLink />
        </div>
      </div>
    </header>
  );
}
