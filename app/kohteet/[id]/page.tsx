import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { CategoryIcon } from "@/components/category-icon";
import { PlaceMap } from "@/components/map/place-map";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { absoluteUrl } from "@/config/site";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { facilitiesFrom, sourceLinks, websiteFrom, type Facility } from "@/lib/places/attributes";
import { luontoonParkUrl } from "@/lib/parks/luontoon";
import { getPlaceDetails, type PlaceDetails } from "@/lib/places/details";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * Place page (SPEC "Kohdesivu"). No generateStaticParams: with Cache
 * Components it must return at least one id, and CI builds have no database.
 * The static shell is prerendered; the place streams in at request time from
 * getPlaceDetails(), which is cached for a day per place.
 */

export async function generateMetadata(props: PageProps<"/kohteet/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const place = await getPlaceDetails(id);
  if (!place) return {};
  const tc = await getTranslations("categories");
  const tm = await getTranslations("map");
  const t = await getTranslations("place");
  const name = place.name ?? tm("unnamed", { category: tc(place.category).toLowerCase() });
  const municipality = typeof place.attributes.municipality === "string" ? place.attributes.municipality : "none";
  return pageMetadata({
    title: t("metaTitle", { name, municipality }),
    description: t("metaDescription", { category: tc(place.category), name: place.name ? place.name : "", municipality }).replace(/\s+/g, " "),
    path: `/kohteet/${place.id}`,
  });
}

export default function PlacePage(props: PageProps<"/kohteet/[id]">) {
  return (
    <>
      <main id="sisalto" className="theme-light flex-1">
        <Suspense fallback={<PlaceSkeleton />}>
          <PlaceContent params={props.params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

function PlaceSkeleton() {
  return (
    // Tall enough that the footer stays below the fold until the content streams in (no layout shift).
    <div className="page-wrap min-h-[100svh] py-12" aria-hidden="true">
      <div className="h-4 w-40 bg-canopy" />
      <div className="mt-6 h-12 w-2/3 bg-canopy" />
      <div className="mt-10 h-72 bg-forest" />
    </div>
  );
}

async function PlaceContent({ params }: Pick<PageProps<"/kohteet/[id]">, "params">) {
  const { id } = await params;
  const place = await getPlaceDetails(id);
  if (!place) notFound();
  const config = await getCachedAppConfig();

  const t = await getTranslations("place");
  const tm = await getTranslations("map");
  const tc = await getTranslations("categories");
  const tr = await getTranslations("routeTypes");
  const format = await getFormatter();

  const distance = (m: number) =>
    m < 1000
      ? format.number(Math.round(m / 10) * 10, { style: "unit", unit: "meter" })
      : format.number(m / 1000, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });

  const name = place.name ?? tm("unnamed", { category: tc(place.category).toLowerCase() });
  const parkUrl =
    place.protected_area?.kind === "national_park" && place.protected_area.name
      ? luontoonParkUrl(place.protected_area.name)
      : null;
  const municipality = typeof place.attributes.municipality === "string" ? place.attributes.municipality : null;
  const facilities = facilitiesFrom(place.attributes);
  const website = websiteFrom(place.attributes);
  const sources = sourceLinks(place.source_refs);
  const mapHash = `#${config.map.placeZoom}/${place.lat.toFixed(5)}/${place.lon.toFixed(5)}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Place",
    additionalType: "https://schema.org/TouristAttraction",
    name,
    url: absoluteUrl(`/kohteet/${place.id}`),
    ...(place.description ? { description: place.description } : {}),
    geo: { "@type": "GeoCoordinates", latitude: place.lat, longitude: place.lon },
    hasMap: absoluteUrl(`/kartta${mapHash}`),
    ...(municipality ? { address: { "@type": "PostalAddress", addressLocality: municipality, addressCountry: "FI" } } : {}),
    ...(place.protected_area?.name ? { containedInPlace: { "@type": "Place", name: place.protected_area.name } } : {}),
    ...(website ? { sameAs: website } : {}),
  };

  return (
    <article className="page-wrap pb-20 pt-8 md:pt-12">
      <JsonLd data={jsonLd} />

      <Link href={`/kartta${mapHash}`} className="inline-flex min-h-11 items-center text-sm text-mist hover:text-accent">
        {t("backToMap")}
      </Link>

      <header className="mt-4 flex items-start gap-4">
        <CategoryIcon category={place.category} size={48} className="mt-1 shrink-0" />
        <div>
          <h1 className="font-heading text-[clamp(1.75rem,4vw,3rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.01em]">
            {name}
          </h1>
          <p className="mt-2 text-mist">
            <span className="text-aurora">{tc(place.category)}</span>
            {municipality && <span> · {municipality}</span>}
          </p>
        </div>
      </header>

      <div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col gap-14">
          <Section title={t("facilities")}>
            {facilities.length > 0 ? (
              <ul className="grid grid-cols-1 border-t border-line sm:grid-cols-2">
                {facilities.map((f) => (
                  <li key={f.key} className="flex items-center gap-3 border-b border-line py-3 text-[0.9375rem]">
                    <span aria-hidden="true" className="size-1.5 shrink-0 bg-ember" />
                    {facilityLabel(f, t)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-mist">{t("noFacilities")}</p>
            )}
            {website && (
              <a
                href={website}
                rel="noopener noreferrer nofollow"
                target="_blank"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:text-snow"
              >
                {t("website")} ↗
              </a>
            )}
          </Section>

          {place.description && (
            <Section title={t("description")}>
              <p className="whitespace-pre-line leading-relaxed text-mist">{place.description}</p>
            </Section>
          )}

          <Section title={t("location")}>
            <ul className="flex flex-col gap-2 text-[0.9375rem] text-mist">
              {place.protected_area && (
                <li>{protectedAreaLabel(place.protected_area, t)}</li>
              )}
              {parkUrl && place.protected_area?.name && (
                <li>
                  {/* Only a link to the park page on luontoon.fi, never content from there. */}
                  <a href={parkUrl} className="text-accent underline underline-offset-4 hover:no-underline" rel="noopener">
                    {t("luontoonLink", { park: place.protected_area.name })}
                  </a>
                </li>
              )}
              {place.near_water_m !== null && <li>{t("nearWater", { distance: distance(place.near_water_m) })}</li>}
              <li>
                {t("coordinates")}: {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
              </li>
            </ul>
          </Section>

          <Section title={t("parking")}>
            <ParkingInfo place={place} distance={distance} t={t} />
          </Section>

          <Section title={t("routes")}>
            {place.routes.length > 0 ? (
              <ul className="border-t border-line">
                {place.routes.map((r) => (
                  <li key={r.id} className="border-b border-line py-3">
                    <div className="font-semibold">{r.name ?? tr(r.route_type as "hiking_trail")}</div>
                    <div className="text-sm text-stone">
                      {tr(r.route_type as "hiking_trail")} ·{" "}
                      {t("routeDistance", {
                        length: r.length_m ? distance(r.length_m) : "–",
                        distance: distance(r.distance_m),
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-mist">{t("routesNone")}</p>
            )}
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <PlaceMap
            config={config.map}
            placeId={place.id}
            center={[place.lon, place.lat]}
            label={tm("mapLabel")}
          />
          <Link
            href={`/kartta${mapHash}`}
            className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent hover:text-snow"
          >
            {t("showOnMap")}
          </Link>
          <p className="bg-forest p-4 text-sm text-stone">{t("photosComing")}</p>

          <Section title={t("sources")} muted>
            <ul className="flex flex-col gap-1 text-sm">
              {sources.map((s) => (
                <li key={`${s.kind}:${s.id}`}>
                  <a href={s.url} rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center text-mist underline decoration-line-strong underline-offset-4 hover:text-accent">
                    {s.kind === "lipas" ? t("sourceLipas", { id: s.id }) : t("sourceOsm", { id: s.id })} ↗
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-stone">
              {t("sourcesNote", { date: format.dateTime(new Date(place.updated_at), { dateStyle: "medium" }) })}
            </p>
          </Section>
        </div>
      </div>
    </article>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"place">>>;

function Section({ title, muted, children }: { title: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <section>
      <h2 className={muted ? "label-sm mb-4 text-stone" : "mb-5 font-heading text-xl font-bold leading-tight text-accent md:text-[1.375rem]"}>{title}</h2>
      {children}
    </section>
  );
}

function ParkingInfo({ place, distance, t }: { place: PlaceDetails; distance: (m: number) => string; t: T }) {
  if (!place.parking) return <p className="text-mist">{t("parkingNone")}</p>;
  const p = place.parking;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
      <div>
        <div className="font-semibold">{p.name ?? t("parking")}</div>
        {p.distance_m !== null && <div className="text-sm text-stone">{t("parkingDistance", { distance: distance(p.distance_m) })}</div>}
      </div>
      <Link href={`/kohteet/${p.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:text-snow">
        {t("parkingOpen")} →
      </Link>
    </div>
  );
}

/** "Nuuksion kansallispuisto" as is; "Kotojärven luonnonsuojelualue" gets no kind suffix either. */
function protectedAreaLabel(area: NonNullable<PlaceDetails["protected_area"]>, t: T): string {
  if (!area.name) return t("protectedAreaUnnamed");
  const kind = t(`protectedKinds.${area.kind}`);
  const name = area.name.toLowerCase().includes(kind) ? area.name : `${area.name} (${kind})`;
  return t("protectedArea", { name });
}

function facilityLabel(f: Facility, t: T): string {
  switch (f.key) {
    case "capacity":
    case "beds":
      return t(`attributes.${f.key}`, { count: f.count });
    case "maintainer":
      return t("attributes.maintainer", { name: f.name });
    case "phone":
      return t("attributes.phone", { phone: f.phone });
    default:
      return t(`attributes.${f.key}`);
  }
}
