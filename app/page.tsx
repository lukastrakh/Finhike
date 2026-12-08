import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/site-footer";

/** Placeholder home page in the sketch's style; the full front page comes with search (step 6). */
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <>
      <main id="sisalto" className="relative flex flex-1 flex-col overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_10%,rgba(63,214,168,0.18),transparent_60%),radial-gradient(ellipse_at_75%_5%,rgba(91,168,232,0.12),transparent_45%)]"
        />
        <div className="relative mx-auto flex w-full max-w-[980px] flex-1 flex-col items-center justify-center px-6 py-24 text-center">
          <p className="eyebrow mb-7 text-aurora">{t("eyebrow")}</p>
          <h1 className="font-heading text-[clamp(2.5rem,6.4vw,5.5rem)] font-extrabold uppercase leading-[0.98] tracking-[-0.01em]">
            {t("title")}
          </h1>
          <p className="mt-7 max-w-[620px] text-lg leading-relaxed text-mist">{t("lead")}</p>
          <Link
            href="/kartta"
            className="mt-10 inline-flex min-h-16 items-center bg-ember px-8 text-base font-semibold text-ink hover:bg-snow"
          >
            {t("openMap")}
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
