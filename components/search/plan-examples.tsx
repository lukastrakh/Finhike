import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { DifficultyMark } from "@/components/difficulty-mark";
import { ExampleRouteMap } from "@/components/home/example-route-map";
import { pickGearRows } from "@/components/home/example-plan";
import type { AppConfig } from "@/config/app-config";
import { planPath } from "@/config/site";
import type { GearItem } from "@/lib/gear/types";
import { getHomeExample, getLiveRouteSlugs, type HomeExample } from "@/lib/home/example";
import { routeTitle } from "@/lib/routes/title";

export const PLAN_EXAMPLES = ["koli", "nuuksio", "tampere"] as const;
export type PlanExampleId = (typeof PLAN_EXAMPLES)[number];

/**
 * /suunnittele start view: three real plans (stored snapshots of real
 * routes and their gear lists, featured_examples), one per example chip.
 * Each card opens the route page while the route exists, then the search.
 */
export async function PlanExamples({ config }: { config: AppConfig["home"] }) {
  const t = await getTranslations("plan");
  const loaded = await Promise.all(
    PLAN_EXAMPLES.map(async (id) => ({ id, example: await getHomeExample(config.planExampleKeys[id]) })),
  );
  const examples = loaded.filter((e): e is { id: PlanExampleId; example: HomeExample } => e.example !== null);
  if (!examples.length) return null;
  const live = new Set(await getLiveRouteSlugs(examples.map((e) => e.example.route.slug)));

  return (
    <section aria-labelledby="valmiit-suunnitelmat">
      <h2 id="valmiit-suunnitelmat" className="font-heading text-[clamp(1.25rem,2.4vw,1.75rem)] font-extrabold leading-tight">
        {t("examplePlansTitle")}
      </h2>
      <p className="mt-2 max-w-[620px] text-mist">{t("examplePlansLead")}</p>
      <ul className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {examples.map(({ id, example }) => (
          <li key={id} className="flex">
            <ExampleCard
              example={example}
              href={
                live.has(example.route.slug)
                  ? `/reitit/${example.route.slug}`
                  : `${planPath}?${new URLSearchParams({ q: t(`examples.${id}`) })}`
              }
              gearRows={config.planExampleGearRows}
              gearKeys={config.exampleGearKeys}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

async function ExampleCard({
  example,
  href,
  gearRows,
  gearKeys,
}: {
  example: HomeExample;
  href: string;
  gearRows: number;
  gearKeys: string[];
}) {
  const t = await getTranslations("plan");
  const th = await getTranslations("home.plan");
  const ts = await getTranslations("search");
  const td = await getTranslations("difficulty");
  const format = await getFormatter();
  const { route, gear } = example;
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const title = routeTitle({ name: route.name, lengthKm: route.lengthKm, overnights: route.overnights }, ts, km);
  const people = gear.inputs.group.adults + gear.inputs.group.children;
  const reason = (i: GearItem) => (i.note ? i.note.replace(/\.$/, "") : i.shared ? th("shared", { count: people }) : "");
  const rows = pickGearRows(gear.result.categories.flatMap((c) => c.items), gearKeys, gearRows, reason);

  // Days from the overnight stops: each day ends at the next stop, the last one back at the start (or the end).
  const stops = [...route.overnights].sort((a, b) => a.day - b.day);
  const days = Array.from({ length: stops.length + 1 }, (_, i) => {
    const from = i === 0 ? null : stops[i - 1];
    const to = i < stops.length ? stops[i] : null;
    return { day: i + 1, to, km: (to ? to.km : route.lengthKm) - (from ? from.km : 0) };
  });

  return (
    <article className="relative flex w-full flex-col bg-canopy">
      <ExampleRouteMap line={route.line} overnights={route.overnights} bbox={route.bbox} label={th("mapLabel", { name: title })} />
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-heading text-lg font-extrabold leading-snug">
          {/* The whole card opens the plan (stretched link). */}
          <Link href={href} className="after:absolute after:inset-0 hover:text-accent">
            {title}
          </Link>
        </h3>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mist">
          <span>{ts("nightsCount", { count: route.nights })}</span>
          <span>{km(route.lengthKm)} km</span>
          {route.difficulty && (
            <span className="inline-flex items-center gap-2 text-snow">
              <DifficultyMark level={route.difficulty} />
              {td(route.difficulty)}
            </span>
          )}
        </p>
        <ol className="mt-5 border-l border-line-strong">
          {days.map((d) => (
            <li key={d.day} className="relative pb-3 pl-5 text-sm last:pb-0">
              <span aria-hidden="true" className="absolute -left-[4.5px] top-[0.4rem] size-2 bg-ember" />
              <span className="font-semibold text-snow">{th("day", { day: d.day })}</span>
              <span className="text-stone"> · {km(d.km)} km → </span>
              <span className="text-snow">{d.to ? d.to.name : th("end", { shape: route.shape })}</span>
            </li>
          ))}
        </ol>
        {rows.length > 0 && (
          <div className="mt-5">
            <h4 className="label-sm text-stone">{t("gearTitle")}</h4>
            <ul className="mt-1">
              {rows.map((item) => (
                <li key={item.id} className="border-b border-line py-2 text-sm last:border-b-0">
                  <span className="text-snow">{item.name}</span>
                  <span className="block text-accent">{reason(item)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-auto pt-4 text-sm font-semibold text-accent">{t("exampleOpen")}</p>
      </div>
    </article>
  );
}
