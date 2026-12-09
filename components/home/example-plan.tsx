import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { ExampleRouteMap } from "@/components/home/example-route-map";
import type { AppConfig } from "@/config/app-config";
import { planPath } from "@/config/site";
import type { GearItem } from "@/lib/gear/types";
import type { HomeExample } from "@/lib/home/example";
import { routeTitle } from "@/lib/routes/title";
import { toSearchParams } from "@/lib/search/filters";

/** Search behind the example query (the same filters the AI would set). */
const EXAMPLE_FILTERS = { nights: 2, place: "Koli", overnight: ["lean_to", "hut"] } as const;

/**
 * Home example (SPEC "Etusivu"): a slice of a real Finhike plan. The query
 * in the search box, the route on a big map with its days as a timeline,
 * and rows of the real gear list made for it, each with its reason.
 * Everything comes from the stored snapshot (featured_examples), so the
 * section keeps working after the generated route itself has expired.
 */
export async function ExamplePlan({ example, config }: { example: HomeExample; config: AppConfig["home"] }) {
  const t = await getTranslations("home.plan");
  const ts = await getTranslations("search");
  const td = await getTranslations("difficulty");
  const tg = await getTranslations("gear");
  const format = await getFormatter();
  const { route, gear, startPlace } = example;
  const { inputs, result } = gear;
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const title = routeTitle({ name: route.name, lengthKm: route.lengthKm, overnights: route.overnights }, ts, km);
  const query = t("query");
  const searchHref = `${planPath}?${toSearchParams({ q: query, ...EXAMPLE_FILTERS, overnight: [...EXAMPLE_FILTERS.overnight] })}`;
  const month = format.dateTime(new Date(`${inputs.startDate}T12:00:00Z`), { month: "long" });
  const people = inputs.group.adults + inputs.group.children;
  const reason = (i: GearItem) => (i.note ? i.note.replace(/\.$/, "") : i.shared ? t("shared", { count: people }) : "");
  const rows = pickGearRows(result.categories.flatMap((c) => c.items), config.exampleGearKeys, config.exampleGearRows, reason);

  // Days from the overnight stops: each day ends at the next stop, the last one back at the start (or the end).
  const stops = [...route.overnights].sort((a, b) => a.day - b.day);
  const days = Array.from({ length: stops.length + 1 }, (_, i) => {
    const from = i === 0 ? null : stops[i - 1];
    const to = i < stops.length ? stops[i] : null;
    return { day: i + 1, from, to, km: (to ? to.km : route.lengthKm) - (from ? from.km : 0) };
  });
  const placeName = (o: (typeof stops)[number]) =>
    o.id ? (
      <Link href={`/kohteet/${o.id}`} className="text-snow underline decoration-line-strong underline-offset-4 hover:text-accent">
        {o.name}
      </Link>
    ) : (
      <span className="text-snow">{o.name}</span>
    );

  return (
    <section aria-labelledby="suunnitelma" className="relative overflow-hidden">
      <div className="relative page-wrap py-20 md:py-28">
        <h2 id="suunnitelma" className="max-w-[900px] font-heading text-[clamp(1.6rem,3.6vw,2.75rem)] font-extrabold leading-[1.04]">
          {t("title")}
        </h2>
        <p className="mt-4 max-w-[620px] text-lg leading-relaxed text-mist">{t("lead")}</p>

        {/* The search as it was typed (same look as the real search box). */}
        <div className="mt-10 flex w-full max-w-[860px] flex-col border border-line-strong bg-night/80 sm:flex-row">
          <p aria-label={t("queryLabel")} className="flex min-h-16 min-w-0 flex-1 items-center px-4 py-3 text-base text-snow md:px-6 md:text-lg">
            {query}
          </p>
          <Link href={searchHref} className="flex min-h-16 shrink-0 items-center justify-center bg-ember px-6 font-semibold text-ink hover:bg-snow hover:text-night md:px-8">
            {t("search")}
          </Link>
        </div>
        <p className="mt-3 text-sm text-stone">{t("meta", { month, adults: inputs.group.adults })}</p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12">
          <ExampleRouteMap line={route.line} overnights={route.overnights} bbox={route.bbox} label={t("mapLabel", { name: title })} />
          <div>
            <h3 className="font-heading text-xl font-extrabold leading-snug text-snow">{title}</h3>
            <p className="mt-2 text-sm text-mist">
              {t("facts", { nights: route.nights, km: km(route.lengthKm), difficulty: route.difficulty ? td(route.difficulty) : "" })}
              {route.score != null && <> · <span className="text-accent">{t("score", { score: route.score })}</span></>}
            </p>
            <ol className="mt-8 border-l border-line-strong">
              {days.map((d) => (
                <li key={d.day} className="relative pb-8 pl-6 last:pb-0">
                  <span aria-hidden="true" className="absolute -left-[5px] top-1.5 size-[9px] bg-ember" />
                  <p className="text-sm font-semibold text-stone">{t("day", { day: d.day })}</p>
                  <p className="mt-1 leading-relaxed text-mist">
                    {d.from ? placeName(d.from) : <span className="text-snow">{startPlace ? t("startNear", { place: startPlace }) : t("start")}</span>}
                    <span className="text-stone"> → {t("dayKm", { km: km(d.km) })} → </span>
                    {d.to ? placeName(d.to) : <span className="text-snow">{t("end", { shape: route.shape })}</span>}
                  </p>
                </li>
              ))}
            </ol>
            <div className="mt-10 border-l border-transparent pl-6">
              <h4 className="text-sm font-semibold text-snow">{t("gearTitle")}</h4>
              <ul className="mt-3 border-t border-line">
                {rows.map((item) => (
                  <li key={item.id} className="border-b border-line py-2.5">
                    <span className="text-snow">
                      {item.quantity > 1 && <span className="tabular-nums text-stone">{item.quantity} × </span>}
                      {item.name}
                    </span>
                    <span className="mt-0.5 block text-sm text-accent">{reason(item)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-mist">
                {t("weight", { weight: tg("weightKg", { kg: format.number(result.totals.packG / 1000, { maximumFractionDigits: 1 }) }) })}
                <Link href={`/varustelista/${gear.shareToken}`} className="inline-flex min-h-11 items-center font-medium text-accent hover:text-snow">
                  {t("fullList")}
                </Link>
              </p>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}

/** Configured rows first (if on the list and they have a reason), then other items with a note. */
export function pickGearRows(items: GearItem[], keys: string[], count: number, reason: (i: GearItem) => string): GearItem[] {
  const withReason = items.filter((i) => reason(i));
  const picked = keys
    .map((k) => withReason.find((i) => i.itemKey === k))
    .filter((i): i is GearItem => Boolean(i));
  for (const i of withReason) {
    if (picked.length >= count) break;
    if (!picked.includes(i) && i.note) picked.push(i);
  }
  return picked.slice(0, count);
}
