import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Photo } from "@/components/photo";
import { SiteFooter } from "@/components/site-footer";
import { guideCheckedDate, guideSafetyId, guideTopics } from "@/config/navigation";
import { guidePhotos, type PhotoSlug } from "@/config/photos";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * Beginner's guide (SPEC "Aloittelijan opas" /opas): the menu topics as
 * sections with official sources, plus safety (112 Suomi). Navigation to
 * the sections is in the site menu (Oppaat dropdown).
 */

type Source = { label: string; url: string };
type Section = { title: string; lead: string; points: string[]; sources: Source[] };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("guide");
  return pageMetadata({ title: t("metaTitle"), description: t("metaDescription"), path: "/opas" });
}

export default async function GuidePage() {
  const t = await getTranslations("guide");
  const tp = await getTranslations("photos");
  const format = await getFormatter();
  const sections: { id: string; data: Section }[] = [
    ...guideTopics.map((id) => ({ id, data: t.raw(`topics.${id}`) as Section })),
    { id: guideSafetyId, data: t.raw("safety") as Section },
  ];
  const checked = format.dateTime(new Date(`${guideCheckedDate}T12:00:00Z`), { day: "numeric", month: "numeric", year: "numeric" });

  return (
    <>
      <main id="sisalto" className="theme-light flex-1">
        <header data-nav-overlay className="theme-dark relative flex h-[40svh] min-h-[320px] items-end overflow-hidden md:h-[50svh] md:min-h-[400px]">
          <Photo
            slug="nuotio-liekit"
            priority
            sources={[{ variant: "wide", media: "(min-width: 768px)" }, { variant: "tall" }]}
            sizes="100vw"
            alt={tp("nuotio-liekit")}
            className="absolute inset-0 block h-full w-full"
            imgClassName="h-full w-full object-cover"
          />
          {/* Dark to the left so the heading stands out from the flames. */}
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-night/90 via-night/75 to-night/55 md:via-night/65 md:to-night/10" />
          <div className="relative page-wrap pb-8 md:pb-12">
            <h1 className="max-w-[900px] font-heading text-[clamp(2rem,5vw,4rem)] font-extrabold uppercase leading-[1.02] [text-shadow:0_2px_12px_rgb(0_0_0/0.5)]">
              {t("title")}
            </h1>
            <p className="mt-4 max-w-[680px] text-lg leading-relaxed text-snow [text-shadow:0_1px_8px_rgb(0_0_0/0.5)] md:mt-6">{t("lead")}</p>
          </div>
        </header>

        <div className="page-wrap flex flex-col gap-16 py-14 md:py-20">
          {sections.map(({ id, data }) => {
            const photo = guidePhotos[id];
            return (
              <GuideSection
                key={id}
                id={id}
                data={data}
                sourcesTitle={t("sourcesTitle")}
                photo={photo ? { slug: photo, alt: tp(photo) } : undefined}
              />
            );
          })}
          <p className="max-w-[760px] border-l-2 border-accent pl-4 text-sm text-mist">{t("checked", { date: checked })}</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function GuideSection({
  id,
  data,
  sourcesTitle,
  photo,
}: {
  id: string;
  data: Section;
  sourcesTitle: string;
  photo?: { slug: PhotoSlug; alt: string };
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-6 gap-6 border-t border-line-strong pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14">
      <div>
        <h2 id={`${id}-title`} className="font-heading text-[clamp(1.375rem,2.6vw,2rem)] font-extrabold leading-[1.05]">
          {data.title}
        </h2>
        <p className="mt-4 max-w-[520px] leading-relaxed text-mist">{data.lead}</p>
        {photo && (
          <Photo
            slug={photo.slug}
            sources={[{ variant: "guide" }]}
            sizes="(min-width: 1024px) 33vw, 100vw"
            alt={photo.alt}
            className="mt-6 hidden max-w-[520px] md:block"
            imgClassName="block h-auto w-full"
          />
        )}
      </div>
      <div className="max-w-[820px]">
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {data.points.map((p, i) => (
            <Point key={i}>{p}</Point>
          ))}
        </ul>
        <h3 className="mt-6 text-sm font-semibold text-stone">{sourcesTitle}</h3>
        <ul className="mt-2 flex flex-col">
          {data.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-sm text-mist underline-offset-4 hover:text-accent hover:underline">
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
