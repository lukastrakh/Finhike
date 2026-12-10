"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { DifficultyMark } from "@/components/difficulty-mark";
import { RouteSketch } from "@/components/routes/route-sketch";
import { ResultsMap } from "@/components/search/results-map";
import type { TripSearch } from "@/components/search/use-trip-search";
import { routeTitle } from "@/lib/routes/title";
import { toSearchParams } from "@/lib/search/filters";
import type { RouteResult } from "@/lib/search/types";

/** Fields the title is made of (search results name their stages differently from the route page). */
const titleFields = (r: RouteResult) => ({ name: r.name, lengthKm: r.lengthKm, overnights: r.overnights, highlights: r.highlights });

function PlanCard({
  route,
  href,
  active,
  onActivate,
}: {
  route: RouteResult;
  href: string;
  active: boolean;
  onActivate: () => void;
}) {
  const t = useTranslations("search");
  const td = useTranslations("difficulty");
  const format = useFormatter();
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const title = routeTitle(titleFields(route), t, km);
  const nights = route.days - 1;
  const stopName = (s: RouteResult["stages"][number]) =>
    s.type === null ? t("dayEnd", { shape: route.shape }) : (s.name ?? t(`overnightTypes.${s.type as "hut"}`));

  return (
    <article
      onMouseEnter={onActivate}
      onFocus={onActivate}
      className={`relative flex gap-4 bg-canopy p-4 transition-shadow md:p-5 ${active ? "shadow-[inset_3px_0_0_var(--color-accent)]" : ""}`}
    >
      <RouteSketch
        geometry={route.geometry}
        bbox={route.bbox}
        points={route.stages.flatMap((s) => (s.point ? [s.point] : []))}
        className="h-[72px] w-24 shrink-0 lg:hidden"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 font-heading text-base font-bold leading-tight [overflow-wrap:anywhere] md:text-lg">
            {/* The whole card opens the plan (stretched link). */}
            <Link href={href} className="after:absolute after:inset-0 hover:text-accent">
              {title}
            </Link>
          </h3>
          {route.score !== null && (
            <span className="shrink-0 text-sm font-semibold text-accent">{t("score", { score: Math.round(route.score) })}</span>
          )}
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-mist">
          <span className="inline-flex items-center gap-2 text-snow">
            <DifficultyMark level={route.difficulty} />
            {td(route.difficulty)}
          </span>
          <span>{t("nightsCount", { count: nights })}</span>
          <span>{km(route.lengthKm)} km</span>
          {route.ascentM !== null && <span className="hidden sm:inline">{t("ascent", { value: format.number(route.ascentM) })}</span>}
        </p>

        {route.stages.length > 1 ? (
          <ol className="mt-3 flex flex-col gap-1 text-sm">
            {route.stages.map((s) => (
              <li key={s.day} className="text-mist">
                <span className="font-semibold text-snow">{t("day", { day: s.day })}</span>
                <span className="text-stone"> · {km(s.km)} km → </span>
                <span className="text-snow">{stopName(s)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-mist">
            <span className="font-semibold text-snow">{nights ? t("days", { count: route.days }) : t("dayTrip")}</span>
            <span className="text-stone"> · {t(`shapes.${route.shape}`)}</span>
            {route.highlights.length > 0 && (
              <span className="block text-stone">
                {t("along")}: {route.highlights.join(", ")}
              </span>
            )}
          </p>
        )}

        <p className="mt-3 flex flex-wrap gap-x-4 text-xs text-stone">
          <span className={route.kind === "official" ? "text-aurora" : "text-lichen"}>{t(`badge.${route.trustBadge as "official"}`)}</span>
          {route.distanceKm !== null && route.distanceKm >= 0.1 && <span>{t("distanceAway", { km: km(route.distanceKm) })}</span>}
          {route.connectorKm >= 0.05 && <span>{t("connector", { km: km(route.connectorKm) })}</span>}
        </p>
      </div>
    </article>
  );
}

/**
 * /suunnittele results: plans as a list (about 60 %) and, on wide screens, a
 * map beside it that stays in view and shows only the plan under the pointer
 * (or last pointed / focused). Phones get a small route drawing in each card.
 */
export function SearchResults({ search }: { search: TripSearch }) {
  const t = useTranslations("search");
  const tp = useTranslations("plan");
  const format = useFormatter();
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  if (search.status === "idle") return null;
  if (search.status === "loading")
    return (
      <div role="status" className="bg-canopy p-5">
        <p className="text-sm text-snow">{t("loading")}</p>
        <p className="mt-1 text-xs text-stone">{t("loadingHint")}</p>
      </div>
    );
  if (search.status === "error" || !search.data)
    return (
      <p role="status" className="bg-canopy p-5 text-sm text-mist">
        {t("error")}
      </p>
    );

  const { routes, centre, radiusKm, built, timedOut } = search.data;
  // The route page gets the search along: pace of official routes, back link.
  const routeQuery = toSearchParams({ ...search.filters, route: undefined }).toString();
  const routeHref = (r: RouteResult) => `/reitit/${r.slug}${routeQuery ? `?${routeQuery}` : ""}`;
  // Routes far from the searched place come only when there are too few near ones, in their own section.
  const nearRoutes = routes.filter((r) => !r.isFar);
  const farRoutes = routes.filter((r) => r.isFar);
  const active = routes.find((r) => r.slug === activeSlug) ?? routes[0] ?? null;
  const name = (r: RouteResult) => routeTitle(titleFields(r), t, (v) => format.number(v, { maximumFractionDigits: 1 }));

  return (
    <section aria-label={t("results")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 role="status" className="font-heading text-lg font-extrabold">
          {t("resultsCount", { count: routes.length })}
        </h2>
        {centre && radiusKm !== null && (
          <span className="text-sm text-stone">
            {t("resultsNear", {
              place: centre.label ?? t("myLocation"),
              km: format.number(radiusKm, { maximumFractionDigits: 0 }),
            })}
          </span>
        )}
      </div>
      {routes.length > 0 && <p className="mt-1 text-sm leading-relaxed text-mist">{t("resultsLead")}</p>}
      {routes.length === 0 && <p className="mt-2 max-w-[640px] leading-relaxed text-mist">{t("noResults")}</p>}
      {timedOut && <p className="mt-1 text-xs text-stone">{t("timedOut")}</p>}
      {!built && <p className="mt-1 text-xs leading-relaxed text-stone">{t("noCentreBuild")}</p>}

      {routes.length > 0 && (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-8">
            {[nearRoutes, farRoutes].map(
              (list, i) =>
                list.length > 0 && (
                  <div key={i === 0 ? "near" : "far"}>
                    {i === 1 && <h2 className="mb-3 font-heading text-lg font-extrabold">{t("farHeading")}</h2>}
                    <ul className="flex flex-col gap-3">
                      {list.map((r) => (
                        <li key={r.id}>
                          <PlanCard route={r} href={routeHref(r)} active={active?.id === r.id} onActivate={() => setActiveSlug(r.slug)} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-[calc(var(--header-h)+1.5rem)] flex h-[calc(100dvh-var(--header-h)-3rem)] max-h-[820px] flex-col">
              <div className="min-h-0 flex-1">
                <ResultsMap route={active} label={active ? tp("mapLabel", { name: name(active) }) : t("results")} />
              </div>
              <p className="mt-2 text-xs text-stone">{tp("mapHint")}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
