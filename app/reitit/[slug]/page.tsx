import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { CategoryIcon } from "@/components/category-icon";
import { DifficultyMark } from "@/components/difficulty-mark";
import { GearListSection } from "@/components/gear/gear-list-section";
import { ElevationProfile } from "@/components/routes/elevation-profile";
import { RouteMap } from "@/components/routes/route-map";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import type { AppConfig } from "@/config/app-config";
import { absoluteUrl, planPath } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { isRealName, startPlaceHint } from "@/lib/routes/start-name";
import { descriptionRequest, getRouteDescription } from "@/lib/routes/description";
import { getRouteDetails, type RouteDetails } from "@/lib/routes/details";
import { routeTitle } from "@/lib/routes/title";
import { hasFilters, parseSearchParams, toSearchParams } from "@/lib/search/filters";
import { mapHashHref } from "@/lib/map/hash";
import { luontoonParkUrl } from "@/lib/parks/luontoon";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * Route page (SPEC "Reittisivu"). Like the place page: static shell, the
 * route streams in at request time (getRouteDetails is cached per route and
 * pace). The search filters may ride along in the query string: their
 * duration sets the pace of an official route, and the back link returns to
 * the same results.
 */

type Props = PageProps<"/reitit/[slug]">;
type T = Awaited<ReturnType<typeof getTranslations<"route">>>;
type F = Awaited<ReturnType<typeof getFormatter>>;

const OVERNIGHT_CATEGORIES = new Set(["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site"]);

/** Search filters in the query string; their duration is the pace for official routes. */
async function searchContext(searchParams: Props["searchParams"], config: AppConfig) {
  const sp = await searchParams;
  const filters = parseSearchParams(
    { get: (k) => (typeof sp[k] === "string" ? (sp[k] as string) : null) },
    config.search.driveTimesMin,
  );
  const nights =
    filters.nights === undefined ? null : filters.nights === 3 ? config.search.multiNightBuildNights : filters.nights;
  return { filters, nights };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params;
  const { nights } = await searchContext(props.searchParams, await getCachedAppConfig());
  const route = await getRouteDetails(slug, nights);
  if (!route) return {};
  const t = await getTranslations("route");
  const ts = await getTranslations("search");
  const td = await getTranslations("difficulty");
  const format = await getFormatter();
  const length = format.number(route.lengthKm, { maximumFractionDigits: 1 });
  const days = route.days === 1 ? t("dayTrip") : ts("days", { count: route.days });
  const name = routeTitle(route, ts);
  return pageMetadata({
    title: t("metaTitle", { name, length, place: route.municipality ?? "none" }),
    description: t("metaDescription", {
      name,
      difficulty: td(route.difficulty).toLowerCase(),
      shape: ts(`shapes.${route.shape}`).toLowerCase(),
      length,
      days: days.toLowerCase(),
    }),
    // Canonical without the search parameters (they only set the pace).
    path: `/reitit/${route.slug}`,
    // Generated routes expire; only official (and later curated) routes are indexed.
    noindex: route.kind === "generated",
  });
}

export default function RoutePage(props: Props) {
  return (
    <>
      <main id="sisalto" className="theme-light flex-1">
        <Suspense fallback={<RouteSkeleton />}>
          <RouteContent params={props.params} searchParams={props.searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

function RouteSkeleton() {
  return (
    // Tall enough that the footer stays below the fold until the content streams in (no layout shift).
    <div className="page-wrap min-h-[100svh] py-12" aria-hidden="true">
      <div className="h-4 w-48 bg-canopy" />
      <div className="mt-6 h-14 w-2/3 bg-canopy" />
      <div className="mt-10 grid grid-cols-2 gap-px md:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-20 bg-forest" />
        ))}
      </div>
      <div className="mt-10 h-96 bg-forest" />
    </div>
  );
}

async function RouteContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;
  const config = await getCachedAppConfig();
  const { filters, nights } = await searchContext(searchParams, config);
  const route = await getRouteDetails(slug, nights);
  if (!route) notFound();

  const t = await getTranslations("route");
  const ts = await getTranslations("search");
  const td = await getTranslations("difficulty");
  const tc = await getTranslations("categories");
  const format = await getFormatter();
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const startHint = startPlaceHint(route, config.routePage.startNameWithinKm);
  const unnamedParking = startHint ? t("parkingNear", { place: startHint }) : t("parkingUnnamed");

  const name = routeTitle(route, ts, km);
  const fromSearch = hasFilters(filters);
  // Back to the same search on /suunnittele; the map page opens centred on the route.
  const searchHref = `${planPath}?${toSearchParams({ ...filters, route: undefined }).toString()}`;
  const mapHref = mapHashHref(route.bbox);
  const region = [
    ...route.protectedAreas.slice(0, 1).map((p) => p.name),
    route.municipality,
  ].filter((v): v is string => Boolean(v));
  // Only a link to the park page on luontoon.fi, never content from there.
  const parkLinks = route.protectedAreas
    .filter((p) => p.kind === "national_park")
    .flatMap((p) => {
      const url = luontoonParkUrl(p.name);
      return url ? [{ name: p.name, url }] : [];
    });
  const wildCamp = route.stages.some((s) => s.overnightType === "wild_camp");
  const dayBreaks = route.stages.slice(0, -1).reduce<number[]>((acc, s) => {
    acc.push((acc.at(-1) ?? 0) + s.lengthKm);
    return acc;
  }, []);

  const itinerary = [
    ...route.stages.flatMap((st) => (st.to && st.overnightType ? [st.to] : [])),
    ...(route.stages.length ? [] : route.placesAlong.filter((p) => OVERNIGHT_CATEGORIES.has(p.category))),
  ];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name,
    url: absoluteUrl(`/reitit/${route.slug}`),
    touristType: "Hiking",
    ...(route.aiDescription ? { description: route.aiDescription } : {}),
    ...(route.municipality
      ? { contentLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: route.municipality, addressCountry: "FI" } } }
      : {}),
    ...(itinerary.length
      ? {
          itinerary: {
            "@type": "ItemList",
            itemListElement: itinerary.map((p, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: { "@type": "Place", name: p.name ?? tc(p.category), url: absoluteUrl(`/kohteet/${p.id}`) },
            })),
          },
        }
      : {}),
  };

  return (
    <article>
      <JsonLd data={jsonLd} />

      {/* Header with the aurora glow of the home hero */}
      <header className="relative overflow-hidden border-b border-line">
        <div className="relative page-wrap pb-10 pt-6 md:pb-14 md:pt-10">
          <Link
            href={fromSearch ? searchHref : "/kartta"}
            className="inline-flex min-h-11 items-center text-sm text-mist hover:text-accent"
          >
            {fromSearch ? t("backToSearch") : t("backToMap")}
          </Link>

          <div className="mt-4 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h1 className="font-heading text-[clamp(1.875rem,5vw,3.75rem)] font-extrabold uppercase leading-[1] tracking-[-0.01em] [overflow-wrap:anywhere]">
                {name}
              </h1>
              <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-mist">
                <span className={route.kind === "official" ? "text-aurora" : "text-lichen"}>
                  {ts(`badge.${route.trustBadge}`)}
                </span>
                {region.length > 0 && <span>{region.join(" · ")}</span>}
              </p>
            </div>
            {route.score !== null && (
              <div className="flex shrink-0 items-end gap-3 md:flex-col md:items-end md:gap-1">
                <span className="font-heading text-[clamp(3.5rem,8vw,6rem)] font-extrabold leading-[0.85] text-snow">
                  {Math.round(route.score)}
                </span>
                <span className="pb-1 text-xs text-stone md:pb-0">
                  {t("score")} {t("scoreOutOf")}
                </span>
              </div>
            )}
          </div>

          {/* Key facts */}
          <dl aria-label={t("facts")} className="mt-10 grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-5">
            <Fact label={t("length")}>{t("kmValue", { value: km(route.lengthKm) })}</Fact>
            <Fact label={t("days")}>{route.days === 1 ? t("dayTrip") : ts("days", { count: route.days })}</Fact>
            <Fact label={t("difficulty")}>
              <span className="inline-flex items-center gap-2.5">
                <DifficultyMark level={route.difficulty} />
                {td(route.difficulty)}
              </span>
            </Fact>
            <Fact label={t("ascent")}>{route.ascentM === null ? "–" : t("mValue", { value: format.number(route.ascentM) })}</Fact>
            <Fact label={t("shape")} wide>
              {ts(`shapes.${route.shape}`)}
            </Fact>
          </dl>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            <a
              href="#varustelista"
              className="col-span-2 inline-flex min-h-12 items-center justify-center bg-ember px-6 sm:justify-start text-sm font-semibold text-ink hover:bg-snow hover:text-night"
            >
              {t("makeGearList")}
            </a>
            <Link
              href={mapHref}
              className="inline-flex min-h-12 items-center justify-center border border-line-strong bg-night/60 px-4 sm:justify-start sm:px-5 text-sm font-medium text-snow hover:border-snow"
            >
              {t("showOnMap")}
            </Link>
            <a
              href={`/reitit/${route.slug}/gpx`}
              download
              className="inline-flex min-h-12 items-center justify-center border border-line-strong bg-night/60 px-4 sm:justify-start sm:px-5 text-sm font-medium text-snow hover:border-snow"
            >
              {t("downloadGpx")}
            </a>
          </div>
        </div>
      </header>

      <div className="page-wrap grid gap-12 py-12 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-14">
        <div className="flex min-w-0 flex-col gap-16">
          <Section title={t("dayByDay")}>
            {route.stages.length > 0 ? (
              <DayByDay route={route} t={t} format={format} tc={tc} td={td} unnamedParking={unnamedParking} />
            ) : (
              <OfficialDays route={route} t={t} format={format} tc={tc} unnamedParking={unnamedParking} />
            )}
          </Section>

          <Section title={t("map")}>
            <RouteMap config={config.map} geometry={route.geometry} bbox={route.bbox} label={t("mapLabel", { name })} />
          </Section>

          <Section title={t("profile")}>
            {route.profile.length > 1 ? (
              <ElevationProfile points={route.profile} dayBreaksKm={dayBreaks} totalKm={route.lengthKm} ascentM={route.ascentM} minSpanM={config.routePage.profileMinSpanM} />
            ) : (
              <p className="text-mist">{t("profileNone")}</p>
            )}
          </Section>

          <Section title={t("description")}>
            <Suspense fallback={<p className="text-mist">{t("aiPending")}</p>}>
              <Description route={route} config={config} />
            </Suspense>
            {route.official?.description && (
              <details className="mt-6 border-t border-line pt-4">
                <summary className="min-h-10 cursor-pointer text-sm font-medium text-mist hover:text-snow">
                  {t("sourceDescription")}
                </summary>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-stone">{route.official.description}</p>
              </details>
            )}
          </Section>
        </div>

        <aside className="flex min-w-0 flex-col gap-14">
          <Scores route={route} config={config} t={t} format={format} />

          <Section title={t("notes")}>
            <ul className="flex flex-col gap-4 text-[0.9375rem] leading-relaxed text-mist">
              <Note>
                {route.connectorKm > 0 ? t("unmarked", { km: km(route.connectorKm) }) : t("unmarkedNone")}
              </Note>
              {wildCamp && <Note accent>{t("wildCampNote")}</Note>}
              {route.protectedAreas.length > 0 && (
                <Note>
                  {t("protectedNote")}{" "}
                  <span className="text-stone">
                    {route.protectedAreas.map((p) => `${p.name} (${t(`protectedKinds.${p.kind}`)})`).join(", ")}
                  </span>
                </Note>
              )}
              {parkLinks.map((p) => (
                <Note key={p.url}>
                  <a href={p.url} className="text-accent underline underline-offset-4 hover:no-underline" rel="noopener">
                    {t("luontoonLink", { park: p.name })}
                  </a>
                </Note>
              ))}
              {route.season === "winter" && <Note>{t("winterNote")}</Note>}
            </ul>
          </Section>

          <Section title={t("trust")}>
            <p className="text-[0.9375rem] leading-relaxed text-mist">{t(`trustText.${route.trustBadge}`)}</p>
            {route.kind === "generated" && route.expiresAt && (
              <p className="mt-3 text-xs text-stone">
                {t("generatedAt", {
                  date: format.dateTime(new Date(route.createdAt), { dateStyle: "medium" }),
                  date2: format.dateTime(new Date(route.expiresAt), { dateStyle: "medium" }),
                })}
              </p>
            )}
          </Section>

          <Section title={t("sources")} muted>
            <p className="text-xs leading-relaxed text-stone">{t("sourcesText")}</p>
            {route.official && (
              <a
                href={`https://www.lipas.fi/liikuntapaikat/${route.official.lipasId}`}
                rel="noopener noreferrer"
                target="_blank"
                className="mt-3 inline-flex min-h-11 items-center text-sm text-mist hover:text-accent"
              >
                {t("sourceLipas", { id: route.official.lipasId })} ↗
              </a>
            )}
          </Section>
        </aside>
      </div>

      <GearListSection
        slug={route.slug}
        nights={nights}
        title={t("gearBandTitle")}
        text={t("gearBandText")}
        config={{
          maxAdults: config.gearList.maxAdults,
          maxChildren: config.gearList.maxChildren,
          itemsTarget: (route.days > 1 ? config.gearList.itemsOvernight : config.gearList.itemsDayTrip)[1],
          maxStartDaysAhead: config.gearList.maxStartDaysAhead,
          forecastDays: config.gearList.forecastDays,
          dailyLimit: config.rateLimits.gearListsPerDayAnonymous,
        }}
      />
    </article>
  );
}

function Section({ title, muted, children }: { title: string; muted?: boolean; children: ReactNode }) {
  return (
    <section>
      <h2 className={muted ? "label-sm mb-4 text-stone" : "mb-5 font-heading text-xl font-bold leading-tight text-accent md:text-[1.375rem]"}>{title}</h2>
      {children}
    </section>
  );
}

function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`bg-night/60 px-4 py-4 md:px-5 ${wide ? "col-span-2 sm:col-span-1" : ""}`}>
      <dt className="text-xs text-stone">{label}</dt>
      <dd className="mt-1.5 font-heading text-base font-bold leading-tight hyphens-auto md:text-lg">{children}</dd>
    </div>
  );
}

function Note({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className={`mt-2 size-1.5 shrink-0 ${accent ? "bg-ember" : "bg-aurora"}`} />
      <span>{children}</span>
    </li>
  );
}

type TC = Awaited<ReturnType<typeof getTranslations<"categories">>>;
type TD = Awaited<ReturnType<typeof getTranslations<"difficulty">>>;

function PlaceLink({ place, tc }: { place: { id: string; name: string | null; category: RouteDetails["placesAlong"][number]["category"] }; tc: TC }) {
  return (
    <Link href={`/kohteet/${place.id}`} className="inline-flex items-center gap-2 font-semibold text-snow hover:text-accent">
      <CategoryIcon category={place.category} size={22} className="shrink-0" />
      <span>
        {place.name ?? tc(place.category)}
        {place.name && <span className="ml-2 text-xs font-normal text-stone">{tc(place.category)}</span>}
      </span>
    </Link>
  );
}

function DayByDay({ route, t, format, tc, td, unnamedParking }: { route: RouteDetails; t: T; format: F; tc: TC; td: TD; unnamedParking: string }) {
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const last = route.stages.length;
  return (
    <ol className="flex flex-col border-t border-line">
      {route.stages.map((s) => {
        const isLast = s.day === last;
        return (
          <li key={s.day} className="grid gap-3 border-b border-line py-5 md:grid-cols-[120px_minmax(0,1fr)_auto] md:gap-6">
            <div>
              <div className="font-heading text-base font-extrabold">{t("day", { day: s.day })}</div>
              <div className="mt-1 inline-flex items-center gap-2 text-xs text-stone">
                <DifficultyMark level={s.difficulty} />
                {td(s.difficulty)}
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-2 text-[0.9375rem]">
              {s.day === 1 && s.from && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="w-20 shrink-0 text-xs text-stone">{t("from")}</span>
                  {s.from.category === "parking" ? (
                    <span className="text-mist">{isRealName(s.from.name) ? s.from.name : unnamedParking}</span>
                  ) : (
                    <PlaceLink place={s.from} tc={tc} />
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="w-20 shrink-0 text-xs text-stone">
                  {s.overnightType ? t("overnight") : t("finish")}
                </span>
                {s.overnightType === "wild_camp" ? (
                  <span className="text-snow">
                    {t("wildCamp")}
                    {s.endPoint && (
                      <span className="ml-2 text-xs text-stone">
                        {t("wildCampAt", { lat: s.endPoint.lat.toFixed(4), lon: s.endPoint.lon.toFixed(4) })}
                      </span>
                    )}
                  </span>
                ) : s.to && s.to.category !== "parking" ? (
                  <PlaceLink place={s.to} tc={tc} />
                ) : (
                  <span className="text-mist">
                    {isLast && route.shape !== "point_to_point" ? t("returnToStart") : (isRealName(s.to?.name) ? s.to.name : unnamedParking)}
                  </span>
                )}
              </div>
            </div>
            <div className="text-sm text-mist md:text-right">
              <div className="font-heading text-lg font-bold text-snow">{t("kmValue", { value: km(s.lengthKm) })}</div>
              <div>
                {t("ascent")} {s.ascentM === null ? "–" : t("mValue", { value: format.number(s.ascentM) })}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function OfficialDays({ route, t, format, tc, unnamedParking }: { route: RouteDetails; t: T; format: F; tc: TC; unnamedParking: string }) {
  const km = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  const overnights = route.placesAlong.filter((p) => OVERNIGHT_CATEGORIES.has(p.category));
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[0.9375rem] leading-relaxed text-mist">
        {t("officialDays", { days: route.days, km: km(route.lengthKm / route.days) })}
      </p>
      {route.startParking && (
        <p className="text-[0.9375rem] text-mist">
          <span className="mr-3 text-xs text-stone">{t("startParking")}</span>
          <Link href={`/kohteet/${route.startParking.id}`} className="font-semibold text-snow hover:text-accent">
            {isRealName(route.startParking.name) ? route.startParking.name : unnamedParking}
          </Link>
          <span className="ml-2 text-xs text-stone">
            {t("startParkingDistance", {
              distance: format.number(route.startParking.distanceM, { style: "unit", unit: "meter" }),
            })}
          </span>
        </p>
      )}
      <div>
        <h3 className="mb-3 font-heading text-xl font-bold leading-tight text-accent md:text-[1.375rem]">{t("overnightAlong")}</h3>
        {overnights.length ? (
          <ul className="border-t border-line">
            {overnights.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 border-b border-line py-3 text-[0.9375rem]">
                <PlaceLink place={p} tc={tc} />
                <span className="shrink-0 text-sm text-stone">{t("atKm", { km: km(p.km) })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-mist">{t("overnightAlongNone")}</p>
        )}
      </div>
    </div>
  );
}

function Scores({ route, config, t, format }: { route: RouteDetails; config: AppConfig; t: T; format: F }) {
  const sub = route.subscores;
  if (!sub || route.score === null) return null;
  const raw = sub.raw ?? {};
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? null : format.number(Math.round(v * 100)));
  const n = (v: number | null | undefined) =>
    v === null || v === undefined ? null : format.number(v, { maximumFractionDigits: 1 });
  // Numeric (rounded to one decimal) so the ICU plural in the message picks the right form.
  const count = (v: number | null | undefined) =>
    v === null || v === undefined ? null : Math.round(v * 10) / 10;
  const rows = (
    [
      ["scenery", [
        pct(raw.near_water_share) !== null && t("raw.nearWater", { share: pct(raw.near_water_share)! }),
        n(raw.viewpoints_per_10km) !== null && t("raw.viewpoints", { value: count(raw.viewpoints_per_10km)! }),
        pct(raw.protected_share) !== null && t("raw.protected", { share: pct(raw.protected_share)! }),
      ]],
      ["tranquility", [
        pct(raw.off_road_share) !== null && t("raw.offRoad", { share: pct(raw.off_road_share)! }),
        n(raw.settlement_m) !== null && t("raw.settlement", { value: format.number(Math.round(raw.settlement_m!)) }),
        n(raw.crossings_per_10km) !== null && t("raw.crossings", { value: count(raw.crossings_per_10km)! }),
      ]],
      ["services", [
        n(raw.sites_per_10km) !== null && t("raw.sites", { value: count(raw.sites_per_10km)! }),
        n(raw.campfires_per_10km) !== null && t("raw.campfires", { value: count(raw.campfires_per_10km)! }),
        n(raw.water_per_10km) !== null && t("raw.water", { value: count(raw.water_per_10km)! }),
        n(raw.toilets_per_10km) !== null && t("raw.toilets", { value: count(raw.toilets_per_10km)! }),
      ]],
    ] as const
  ).map(([key, lines]) => ({ key, value: sub[key] ?? null, lines: lines.filter((l): l is string => Boolean(l)) }));

  return (
    <Section title={t("scores")}>
      <div className="bg-forest/80 p-5">
        <ul className="flex flex-col gap-5">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-snow">
                  {t(`subscores.${r.key}`)}
                  <span className="ml-2 text-xs font-normal text-stone">
                    {t("weight", { weight: Math.round(config.scoring.weights[r.key] * 100) })}
                  </span>
                </span>
                <span className="font-heading text-xl font-extrabold">{r.value === null ? "–" : Math.round(r.value)}</span>
              </div>
              <div
                className="mt-2 h-1.5 bg-line"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={r.value ?? 0}
                aria-label={t(`subscores.${r.key}`)}
              >
                <div className="h-full bg-aurora" style={{ width: `${Math.max(0, Math.min(100, r.value ?? 0))}%` }} />
              </div>
              {r.lines.length > 0 && (
                <ul className="mt-2 flex flex-col gap-0.5 text-xs leading-relaxed text-stone">
                  {r.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-stone">
          {t("scoreExplain")} {t("scoreTypical")}
        </p>
      </div>
    </Section>
  );
}

async function Description({ route, config }: { route: RouteDetails; config: AppConfig }) {
  const t = await getTranslations("route");
  let text: string;
  try {
    text = await getRouteDescription(descriptionRequest(route), config);
  } catch (err) {
    console.error("route description failed:", err instanceof Error ? err.message : err);
    return <p className="text-mist">{t("aiUnavailable")}</p>;
  }
  return (
    <div>
      <p className="mb-3 inline-flex items-center gap-2 border border-aurora/40 bg-aurora/10 px-2.5 py-1 text-xs font-medium text-aurora">
        <span aria-hidden="true">✦</span>
        {t("aiLabel")}
      </p>
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="mt-3 max-w-[68ch] leading-relaxed text-mist first:mt-0">
          {para}
        </p>
      ))}
    </div>
  );
}
