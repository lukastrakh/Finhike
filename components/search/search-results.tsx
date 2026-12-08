"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import type { TripSearch } from "@/components/search/use-trip-search";
import { toSearchParams } from "@/lib/search/filters";
import { routeTitle } from "@/lib/routes/title";
import type { RouteResult } from "@/lib/search/types";

const difficultyDot: Record<RouteResult["difficulty"], string> = {
  easy: "bg-difficulty-easy",
  moderate: "bg-difficulty-moderate",
  hard: "bg-difficulty-hard",
};

function useRouteTitle() {
  const t = useTranslations("search");
  const format = useFormatter();
  return (r: RouteResult) => routeTitle(r, t, (km) => format.number(km, { maximumFractionDigits: 1 }));
}

function ResultCard({
  route,
  routeHref,
  mapHref,
  selected,
  onSelect,
}: {
  route: RouteResult;
  routeHref: string;
  mapHref?: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const t = useTranslations("search");
  const td = useTranslations("difficulty");
  const format = useFormatter();
  const title = useRouteTitle()(route);
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const places = route.overnights.length
    ? route.overnights.map((o) => o.name ?? t(`overnightTypes.${o.type as "hut"}`))
    : route.highlights;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span
          className={`eyebrow text-[0.6875rem] ${route.kind === "official" ? "text-aurora" : "text-lichen"}`}
        >
          {t(`badge.${route.trustBadge as "official"}`)}
        </span>
        {route.score !== null && (
          <span className="flex flex-col items-end leading-none" aria-label={t("score", { score: Math.round(route.score) })}>
            <span className="font-heading text-xl font-extrabold">{Math.round(route.score)}</span>
            <span aria-hidden="true" className="mt-1 text-[0.625rem] uppercase tracking-wider text-stone">
              {t("scoreLabel")}
            </span>
          </span>
        )}
      </div>
      <h3 className="mt-2 font-heading text-base font-bold uppercase leading-tight">{title}</h3>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mist">
        <li className="flex items-center gap-2 text-snow">
          <span aria-hidden="true" className={`inline-block size-2.5 ${difficultyDot[route.difficulty]}`} />
          {td(route.difficulty)}
        </li>
        <li>{t("days", { count: route.days })}</li>
        <li>{format.number(route.lengthKm, { maximumFractionDigits: 1 })} km</li>
        {route.ascentM !== null && <li>{t("ascent", { value: format.number(route.ascentM) })}</li>}
        <li>{t(`shapes.${route.shape}`)}</li>
      </ul>
      {places.length > 0 && (
        <p className="mt-3 text-sm leading-relaxed text-stone">
          <span className="text-mist">{route.overnights.length ? t("overnights") : t("along")}:</span>{" "}
          {places.join(", ")}
        </p>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 text-xs text-stone">
        {route.distanceKm !== null && <span>{t("distanceAway", { km: km(route.distanceKm) })}</span>}
        {route.connectorKm > 0 && <span>{t("connector", { km: km(route.connectorKm) })}</span>}
      </p>
    </>
  );

  const frame = `border transition-colors ${
    selected ? "border-ember bg-canopy" : "border-line bg-forest/80 hover:border-line-strong hover:bg-canopy"
  }`;
  const bodyCls = "block w-full p-4 pb-3 text-left";
  return (
    <article className={frame}>
      {onSelect ? (
        <button type="button" aria-pressed={selected} onClick={onSelect} className={bodyCls} data-route={route.slug}>
          {body}
        </button>
      ) : (
        <Link href={routeHref} className={bodyCls}>
          {body}
        </Link>
      )}
      <div className="flex flex-wrap gap-x-5 border-t border-line/70 px-4 py-2 text-sm font-medium">
        {onSelect ? (
          <Link href={routeHref} className="inline-flex min-h-10 items-center text-ember hover:text-snow">
            {t("openRoute")}
          </Link>
        ) : (
          <>
            <Link href={routeHref} className="inline-flex min-h-10 items-center text-ember hover:text-snow">
              {t("openRoute")}
            </Link>
            {mapHref && (
              <Link href={mapHref} className="inline-flex min-h-10 items-center text-mist hover:text-snow">
                {t("showOnMap")}
              </Link>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** Results for the current filters: loading, empty and error states, then cards. */
export function SearchResults({
  search,
  mapHrefFor,
  onSelect,
  layout = "list",
}: {
  search: TripSearch;
  /** Map page link (home page cards). */
  mapHrefFor?: (route: RouteResult) => string;
  onSelect?: (route: RouteResult) => void;
  layout?: "list" | "grid";
}) {
  const t = useTranslations("search");
  const format = useFormatter();

  if (search.status === "idle") return null;
  if (search.status === "loading")
    return (
      <div role="status" className="border border-line bg-forest/80 p-4">
        <p className="text-sm text-snow">{t("loading")}</p>
        <p className="mt-1 text-xs text-stone">{t("loadingHint")}</p>
      </div>
    );
  if (search.status === "error" || !search.data)
    return (
      <p role="status" className="border border-line bg-forest/80 p-4 text-sm text-mist">
        {t("error")}
      </p>
    );

  const { routes, centre, radiusKm, built, timedOut } = search.data;
  // The route page gets the search along: pace of official routes, back link.
  const routeQuery = toSearchParams({ ...search.filters, route: undefined }).toString();
  const routeHref = (r: RouteResult) => `/reitit/${r.slug}${routeQuery ? `?${routeQuery}` : ""}`;
  return (
    <section aria-label={t("results")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 role="status" className="font-heading text-sm font-extrabold uppercase tracking-wide">
          {t("resultsCount", { count: routes.length })}
        </h2>
        {centre && radiusKm !== null && (
          <span className="text-xs text-stone">
            {t("resultsNear", {
              place: centre.label ?? t("myLocation"),
              km: format.number(radiusKm, { maximumFractionDigits: 0 }),
            })}
          </span>
        )}
      </div>
      {routes.length > 0 && <p className="text-xs leading-relaxed text-mist">{t("resultsLead")}</p>}
      {routes.length === 0 && <p className="text-sm leading-relaxed text-mist">{t("noResults")}</p>}
      {timedOut && <p className="text-xs text-stone">{t("timedOut")}</p>}
      {!built && <p className="text-xs leading-relaxed text-stone">{t("noCentreBuild")}</p>}
      <ul className={layout === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-3"}>
        {routes.map((r) => (
          <li key={r.id}>
            <ResultCard
              route={r}
              routeHref={routeHref(r)}
              mapHref={mapHrefFor?.(r)}
              selected={search.filters.route === r.slug}
              onSelect={onSelect ? () => onSelect(r) : undefined}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
