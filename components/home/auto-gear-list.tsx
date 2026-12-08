import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { Reveal } from "@/components/home/reveal";
import type { AppConfig } from "@/config/app-config";
import type { HomeExample } from "@/lib/home/example";
import { routeTitle } from "@/lib/routes/title";

const PRIORITY_MARK: Record<string, string> = { essential: "bg-ember", recommended: "bg-aurora", optional: "bg-stone" };
const FACTORS = ["weather", "season", "duration", "overnight", "group", "shared"] as const;

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase("fi") + s.slice(1);

/**
 * Home gear section (SPEC "Etusivu"): categories of the real list made for
 * the example route, and briefly what the list took into account, each with
 * the value from that trip.
 */
export async function AutoGearList({ example, config }: { example: HomeExample; config: AppConfig["home"] }) {
  const t = await getTranslations("home.gearSection");
  const tg = await getTranslations("gear");
  const ts = await getTranslations("search");
  const format = await getFormatter();
  const { route, gear } = example;
  const { inputs, result } = gear;
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const title = routeTitle({ name: route.name, lengthKm: route.lengthKm, overnights: route.overnights }, ts, km);
  const start = new Date(`${inputs.startDate}T12:00:00Z`);
  const typical = inputs.weather.typical;
  const shared = result.categories.flatMap((c) => c.items).filter((i) => i.shared && i.priority !== "optional");
  const kg = format.number(result.totals.packG / 1000, { maximumFractionDigits: 1 });
  const names = route.overnights.map((o) => o.name).filter(Boolean) as string[];

  const examples: Record<(typeof FACTORS)[number], string> = {
    weather: t("examples.weather", {
      month: capitalize(format.dateTime(start, { month: "long" })),
      region: tg(`regions.${inputs.weather.region}`),
      min: format.number(Math.round(typical.minC)),
      max: format.number(Math.round(typical.maxC)),
    }),
    season: t("examples.season", { hours: format.number(Math.round(typical.daylightH)) }),
    duration: t("examples.duration", { days: route.days, nights: route.nights }),
    overnight: t("examples.overnight", { places: format.list(names, { type: "conjunction" }) }),
    group: t("examples.group", { adults: inputs.group.adults }),
    shared: t("examples.shared", {
      items: format.list(shared.slice(0, config.sharedItemsShown).map((i) => i.name), { type: "conjunction" }),
    }),
  };
  const categories = config.gearExcerptCategories
    .map((id) => result.categories.find((c) => c.id === id))
    .filter((c): c is (typeof result.categories)[number] => Boolean(c && c.items.length));

  return (
    <section aria-labelledby="varustelista" className="relative">
      <div className="page-wrap grid gap-12 py-20 md:py-28 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16 xl:gap-24">
        <div className="lg:order-2 lg:pt-4">
          <h2 id="varustelista" className="font-heading text-[clamp(1.6rem,3.6vw,2.75rem)] font-extrabold leading-[1.04]">
            {t("title")}
          </h2>
          <p className="mt-5 max-w-[520px] text-lg leading-relaxed text-mist">{t("lead")}</p>
          <dl className="mt-9 grid max-w-[520px] grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            {FACTORS.map((f) => (
              <div key={f} className="contents">
                <dt className="font-semibold text-snow">{t(`factors.${f}`)}</dt>
                <dd className="text-mist">{examples[f]}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 max-w-[520px] text-sm text-stone">{t("weatherNote")}</p>
          <Link href="/#haku" className="mt-9 inline-flex min-h-12 items-center bg-ember px-6 font-semibold text-ink hover:bg-snow">
            {t("cta")}
          </Link>
        </div>

        <Reveal className="lg:order-1">
          <div className="reveal-up bg-forest/70 p-5 sm:p-7">
            <p className="font-semibold text-snow">{t("listTitle", { title })}</p>
            <p className="mt-1 text-sm text-mist">
              {t("listMeta", {
                date: format.dateTime(start, { day: "numeric", month: "numeric", year: "numeric" }),
                adults: inputs.group.adults,
                weight: tg("weightKg", { kg }),
              })}
            </p>
            <div className="mt-6 flex flex-col gap-7">
              {categories.map((c) => {
                const rows = c.items.slice(0, config.gearCategoryMaxRows);
                const more = c.items.length - rows.length;
                return (
                  <div key={c.id}>
                    <h3 className="text-sm font-semibold text-aurora">{tg(`categories.${c.id}`)}</h3>
                    <ul className="mt-2 flex flex-col gap-px">
                      {rows.map((item) => (
                        <li key={item.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 bg-night/70 px-4 py-3">
                          <span className="text-snow">
                            {item.quantity > 1 && <span className="tabular-nums text-stone">{item.quantity} × </span>}
                            {item.name}
                          </span>
                          <span className="flex items-center gap-2 text-sm text-mist">
                            <span aria-hidden="true" className={`size-2 ${PRIORITY_MARK[item.priority] ?? "bg-stone"}`} />
                            {tg(`priority.${item.priority}`)}
                          </span>
                          {item.note && <span className="col-span-2 text-sm text-stone">{item.note}</span>}
                        </li>
                      ))}
                    </ul>
                    {more > 0 && <p className="mt-2 text-sm text-stone">{t("moreInCategory", { count: more })}</p>}
                  </div>
                );
              })}
            </div>
            <Link href={`/varustelista/${gear.shareToken}`} className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-ember hover:text-snow">
              {t("fullList")} →
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
