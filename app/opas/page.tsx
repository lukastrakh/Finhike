import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/site-footer";
import { guideCheckedDate, guideSafetyId, guideTopics, sports } from "@/config/navigation";

/*
 * Beginner's guide (SPEC "Aloittelijan opas" /opas): the menu topics as
 * sections with official sources, plus safety (112 Suomi). The index at the
 * top doubles as the mobile "Oppaat" tab: sections Oppaat and Lajit.
 */

type Source = { label: string; url: string };
type Section = { title: string; lead: string; points: string[]; sources: Source[] };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("guide");
  return { title: t("metaTitle"), description: t("metaDescription") };
}

export default async function GuidePage() {
  const t = await getTranslations("guide");
  const tn = await getTranslations("site.nav");
  const format = await getFormatter();
  const locale = (await getLocale()) as "fi" | "en";
  const sections: { id: string; data: Section }[] = [
    ...guideTopics.map((id) => ({ id, data: t.raw(`topics.${id}`) as Section })),
    { id: guideSafetyId, data: t.raw("safety") as Section },
  ];
  const checked = format.dateTime(new Date(`${guideCheckedDate}T12:00:00Z`), { day: "numeric", month: "numeric", year: "numeric" });

  return (
    <>
      <main id="sisalto" className="flex-1">
        <header className="relative overflow-hidden border-b border-line">
          <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
          <div className="relative page-wrap pb-12 pt-12 md:pb-16 md:pt-16">
            <p className="eyebrow text-aurora">{t("eyebrow")}</p>
            <h1 className="mt-4 max-w-[900px] font-heading text-[clamp(2rem,5vw,4rem)] font-extrabold uppercase leading-[1.02]">{t("title")}</h1>
            <p className="mt-6 max-w-[680px] text-lg leading-relaxed text-mist">{t("lead")}</p>

            <div className="mt-10 grid gap-px border border-line bg-line md:grid-cols-[2fr_1fr]">
              <nav aria-labelledby="opas-oppaat" className="bg-forest p-5 md:p-6">
                <h2 id="opas-oppaat" className="eyebrow text-[0.6875rem] text-stone">{t("guidesTitle")}</h2>
                <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
                  {sections.map(({ id, data }) => (
                    <li key={id}>
                      <a href={`#${id}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-line text-snow hover:text-ember">
                        {data.title}
                        <span aria-hidden="true" className="text-stone">↓</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              <section aria-labelledby="opas-lajit" className="bg-forest p-5 md:p-6">
                <h2 id="opas-lajit" className="eyebrow text-[0.6875rem] text-stone">{t("sportsTitle")}</h2>
                {sports.length ? (
                  <ul className="mt-3">
                    {sports.map((s) => (
                      <li key={s.slug}>
                        <Link href={s.href} className="flex min-h-11 items-center border-b border-line text-snow hover:text-ember">
                          {s.name[locale] ?? s.name.fi}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-mist">{tn("sportsComingSoon")}</p>
                )}
              </section>
            </div>
          </div>
        </header>

        <div className="page-wrap flex flex-col gap-16 py-14 md:py-20">
          {sections.map(({ id, data }, i) => (
            <GuideSection key={id} id={id} index={i + 1} data={data} sourcesTitle={t("sourcesTitle")} />
          ))}
          <p className="max-w-[760px] border-l-2 border-ember pl-4 text-sm text-mist">{t("checked", { date: checked })}</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function GuideSection({ id, index, data, sourcesTitle }: { id: string; index: number; data: Section; sourcesTitle: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-6 gap-6 border-t border-line-strong pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14">
      <div>
        <span aria-hidden="true" className="font-heading text-sm font-extrabold text-ember">
          {String(index).padStart(2, "0")}
        </span>
        <h2 id={`${id}-title`} className="mt-2 font-heading text-[clamp(1.375rem,2.6vw,2rem)] font-extrabold uppercase leading-[1.05]">
          {data.title}
        </h2>
        <p className="mt-4 max-w-[520px] leading-relaxed text-mist">{data.lead}</p>
      </div>
      <div className="max-w-[820px]">
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {data.points.map((p, i) => (
            <Point key={i}>{p}</Point>
          ))}
        </ul>
        <h3 className="eyebrow mt-6 text-[0.6875rem] text-stone">{sourcesTitle}</h3>
        <ul className="mt-2 flex flex-col">
          {data.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-sm text-mist underline-offset-4 hover:text-ember hover:underline">
                {s.label} ↗
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Point({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-4 py-3.5 leading-relaxed text-snow">
      <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 bg-aurora" />
      <span>{children}</span>
    </li>
  );
}
