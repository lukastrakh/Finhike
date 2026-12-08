import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";

import { ExampleRouteMap } from "@/components/home/example-route-map";
import { Reveal } from "@/components/home/reveal";
import { TypingQuery } from "@/components/home/typing-query";
import type { AppConfig } from "@/config/app-config";
import type { HomeExample } from "@/lib/home/example";
import { routeTitle } from "@/lib/routes/title";
import { toSearchParams } from "@/lib/search/filters";

/** Search behind the example query (the same filters the AI would set). */
const EXAMPLE_FILTERS = { nights: 2, place: "Koli", overnight: ["lean_to", "hut"] } as const;
const STEP_DELAY_MS = 350;

/**
 * "Toiveesta reitiksi" (SPEC "Etusivu"): two points on a dashed ember
 * trail. The query typed into the search box, and the route Finhike built
 * for it on a map with its overnight stops. The gear list for the same trip
 * is the next home section.
 */
export async function HowItWorks({ example, config }: { example: HomeExample; config: AppConfig["home"] }) {
  const t = await getTranslations("home.how");
  const ts = await getTranslations("search");
  const td = await getTranslations("difficulty");
  const format = await getFormatter();
  const { route } = example;
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const title = routeTitle({ name: route.name, lengthKm: route.lengthKm, overnights: route.overnights }, ts, km);
  const searchHref = `/kartta?${toSearchParams({ q: t("ask.query"), ...EXAMPLE_FILTERS, overnight: [...EXAMPLE_FILTERS.overnight] })}`;

  return (
    <section aria-labelledby="miten" className="relative overflow-hidden">
      <div aria-hidden="true" className="contours pointer-events-none absolute inset-0 opacity-[0.07]" />
      <div className="relative page-wrap py-20 md:py-28">
        <h2 id="miten" className="max-w-[900px] font-heading text-[clamp(1.6rem,3.6vw,2.75rem)] font-extrabold leading-[1.04]">
          {t("title")}
        </h2>

        <Reveal className="relative mt-14">
          <div
            aria-hidden="true"
            className="trail-line absolute bottom-0 left-[7px] top-2 border-l-2 border-dashed border-ember lg:left-0 lg:right-0 lg:top-[7px] lg:bottom-auto lg:border-l-0 lg:border-t-2"
          />
          <ol className="relative grid gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 xl:gap-20">
            <Step index={0} title={t("ask.title")} text={t("ask.text")}>
              <TypingQuery text={t("ask.query")} label={t("ask.fieldLabel")} submit={t("ask.submit")} msPerChar={config.typingMsPerChar} />
              <Link href={searchHref} className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-ember hover:text-snow">
                {t("ask.tryIt")}
              </Link>
            </Step>

            <Step index={1} title={t("plan.title")} text={t("plan.text")} hollow>
              <div className="bg-forest">
                <ExampleRouteMap
                  line={route.line}
                  overnights={route.overnights}
                  bbox={route.bbox}
                  label={t("plan.mapLabel", { name: title })}
                />
                <div className="p-4 sm:p-5">
                  <p className="font-semibold text-snow">{title}</p>
                  <p className="mt-1 text-sm text-mist">
                    {t("plan.facts", {
                      nights: route.nights,
                      km: km(route.lengthKm),
                      difficulty: route.difficulty ? td(route.difficulty) : "",
                    })}
                    {route.score != null && <> · <span className="text-ember">{t("plan.score", { score: route.score })}</span></>}
                  </p>
                  <ul className="mt-4 flex flex-col gap-2 text-sm">
                    {route.overnights.map((o) => (
                      <li key={o.day} className="flex items-baseline gap-3">
                        <span className="w-10 shrink-0 text-stone">{t("plan.night", { day: o.day })}</span>
                        {o.id ? (
                          <Link href={`/kohteet/${o.id}`} className="text-snow underline decoration-line-strong underline-offset-4 hover:text-ember">
                            {o.name}
                          </Link>
                        ) : (
                          <span className="text-snow">{o.name}</span>
                        )}
                        <span className="ml-auto shrink-0 tabular-nums text-stone">{t("plan.atKm", { km: km(o.km) })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Step>
          </ol>
        </Reveal>
        <p className="mt-12 text-sm text-stone">{t("note")}</p>
      </div>
    </section>
  );
}

function Step({
  index,
  title,
  text,
  hollow = false,
  children,
}: {
  index: number;
  title: string;
  text: string;
  hollow?: boolean;
  children: ReactNode;
}) {
  const delay = { "--reveal-delay": `${(index + 1) * STEP_DELAY_MS}ms` } as CSSProperties;
  return (
    <li className="relative pl-10 lg:pl-0 lg:pt-12">
      <span
        aria-hidden="true"
        style={delay}
        className={`trail-dot absolute left-0 top-0 size-4 outline outline-4 outline-night ${hollow ? "border-[3px] border-ember bg-night" : "bg-ember"}`}
      />
      <div className="reveal-up" style={delay}>
        <h3 className="font-heading text-xl font-extrabold leading-snug text-snow">{title}</h3>
        <p className="mt-3 max-w-[460px] leading-relaxed text-mist">{text}</p>
        <div className="mt-7">{children}</div>
      </div>
    </li>
  );
}
