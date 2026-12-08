import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { ScrollToHash } from "@/components/scroll-to-hash";
import { SiteFooter } from "@/components/site-footer";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * About and sources (SPEC "Tietoa ja lähteet" /tietoa): what the service
 * does, data sources and licences, and a plain-language explanation of the
 * score and difficulty. Weights and limits come from the app config.
 */

type Source = { name: string; use: string; license: string; url: string };

const DIFFICULTY_BG = { easy: "bg-difficulty-easy", moderate: "bg-difficulty-moderate", hard: "bg-difficulty-hard" } as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("about");
  return pageMetadata({ title: t("metaTitle"), description: t("metaDescription"), path: "/tietoa" });
}

export default async function AboutPage() {
  const t = await getTranslations("about");
  const sources = t.raw("sources") as Source[];
  return (
    <>
      <main id="sisalto" className="flex-1">
        <header className="relative overflow-hidden border-b border-line">
          <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
          <div className="relative page-wrap pb-12 pt-12 md:pb-16 md:pt-16">
            <p className="eyebrow text-aurora">{t("eyebrow")}</p>
            <h1 className="mt-4 max-w-[900px] font-heading text-[clamp(2rem,5vw,4rem)] font-extrabold uppercase leading-[1.02]">{t("title")}</h1>
            <p className="mt-6 max-w-[720px] text-lg leading-relaxed text-mist">{t("lead")}</p>
          </div>
        </header>

        <div className="page-wrap flex flex-col gap-16 py-14 md:py-20">
          <Block id="palvelu" title={t("whatTitle")}>
            <ul className="flex flex-col divide-y divide-line border-y border-line">
              {(t.raw("what") as string[]).map((p, i) => (
                <li key={i} className="flex gap-4 py-3.5 leading-relaxed">
                  <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 bg-aurora" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </Block>

          <Block id="lahteet" title={t("sourcesTitle")} lead={t("sourcesLead")}>
            <div className="overflow-x-auto border border-line">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-forest text-[0.6875rem] uppercase tracking-wider text-stone">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">{t("sourceCols.source")}</th>
                    <th scope="col" className="px-4 py-3 font-semibold">{t("sourceCols.use")}</th>
                    <th scope="col" className="px-4 py-3 font-semibold">{t("sourceCols.license")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sources.map((s) => (
                    <tr key={s.name}>
                      <th scope="row" className="px-4 py-3 font-medium">
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-snow underline-offset-4 hover:text-ember hover:underline">
                          {s.name} ↗
                        </a>
                      </th>
                      <td className="px-4 py-3 text-mist">{s.use}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-mist">{s.license}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-sm text-stone">{t("sourcesNote")}</p>
          </Block>

          <Suspense fallback={<div className="h-96 bg-forest" aria-hidden="true" />}>
            <ScoreAndDifficulty />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

async function ScoreAndDifficulty() {
  const t = await getTranslations("about");
  const td = await getTranslations("difficulty");
  const config = await getCachedAppConfig();
  const { weights } = config.scoring;
  const d = config.difficulty;
  const pct = (v: number) => Math.round(v * 100);
  const parts = [
    { key: "scenery", weight: weights.scenery, values: { waterM: config.scoring.nearWaterM } },
    { key: "tranquility", weight: weights.tranquility, values: {} },
    { key: "services", weight: weights.services, values: { servicesM: config.scoring.servicesWithinM } },
  ] as const;
  const rows = [
    { level: "easy", km: t("difficultyRows.easy.km", { km: d.easy.maxKmPerDay }), ascent: t("difficultyRows.easy.ascent", { m: d.easy.maxAscentPerDay }), terrain: t("difficultyRows.easy.terrain") },
    {
      level: "moderate",
      km: t("difficultyRows.moderate.km", { min: d.moderate.minKmPerDay, max: d.moderate.maxKmPerDay }),
      ascent: t("difficultyRows.moderate.ascent", { min: d.easy.maxAscentPerDay, max: d.moderate.maxAscentPerDay }),
      terrain: t("difficultyRows.moderate.terrain", { share: pct(d.terrain.moderateUnmarkedShare) }),
    },
    {
      level: "hard",
      km: t("difficultyRows.hard.km", { km: d.moderate.maxKmPerDay }),
      ascent: t("difficultyRows.hard.ascent", { m: d.moderate.maxAscentPerDay }),
      terrain: t("difficultyRows.hard.terrain", { share: pct(d.terrain.hardUnmarkedShare) }),
    },
  ] as const;

  return (
    <>
      <Block id="pisteet" title={t("scoreTitle")} lead={t("scoreLead")}>
        <p className="text-mist">{t("scoreParts")}</p>
        <div className="mt-4 grid gap-px border border-line bg-line md:grid-cols-3">
          {parts.map((p) => (
            <div key={p.key} className="bg-forest p-5">
              <p className="font-heading text-3xl font-extrabold tabular-nums text-ember">{pct(p.weight)} %</p>
              <h3 className="mt-2 font-heading text-sm font-extrabold uppercase tracking-wide">{t(`parts.${p.key}.name`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mist">{t(`parts.${p.key}.text`, p.values)}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 max-w-[820px] leading-relaxed text-mist">{t("scorePercentile")}</p>
        <p className="mt-3 max-w-[820px] leading-relaxed text-mist">{t("scoreUsers")}</p>
      </Block>

      <Block id="vaikeus" title={t("difficultyTitle")} lead={t("difficultyLead")}>
        <div className="overflow-x-auto border border-line">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-forest text-[0.6875rem] uppercase tracking-wider text-stone">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t("difficultyCols.level")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("difficultyCols.km")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("difficultyCols.ascent")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("difficultyCols.terrain")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.level}>
                  <th scope="row" className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden="true" className={`size-2.5 ${DIFFICULTY_BG[r.level]}`} />
                      {td(r.level)}
                    </span>
                  </th>
                  <td className="px-4 py-3 text-mist">{r.km}</td>
                  <td className="px-4 py-3 text-mist">{r.ascent}</td>
                  <td className="px-4 py-3 text-mist">{r.terrain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-[820px] text-sm leading-relaxed text-stone">
          {t("difficultyWinter", { percent: pct(d.winterDistanceMultiplier) })}
        </p>
        <div className="mt-8 max-w-[820px] border-l-2 border-ember pl-4">
          <h3 className="font-heading text-sm font-extrabold uppercase tracking-wide">{t("reliabilityTitle")}</h3>
          <p className="mt-2 leading-relaxed text-mist">{t("reliability")}</p>
        </div>
      </Block>
      <ScrollToHash />
    </>
  );
}

function Block({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-6 gap-6 border-t border-line-strong pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14">
      <div>
        <h2 id={`${id}-title`} className="font-heading text-[clamp(1.375rem,2.6vw,2rem)] font-extrabold uppercase leading-[1.05]">{title}</h2>
        {lead && <p className="mt-4 max-w-[520px] leading-relaxed text-mist">{lead}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
