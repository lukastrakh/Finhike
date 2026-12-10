import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { AppConfig } from "@/config/app-config";
import { regions } from "@/config/regions";
import { planPath } from "@/config/site";
import { getParksWithRoutes, getTopRoutes } from "@/lib/home/explore";
import { toSearchParams } from "@/lib/search/filters";
import { compareFi } from "@/lib/sort";

const planHref = (place: string, lat: number, lon: number, driveTime: number) =>
  `${planPath}?${toSearchParams({ place, lat, lon, driveTime })}`;

const linkClass = "inline-flex min-h-9 items-center text-snow underline decoration-line-strong underline-offset-4 hover:text-accent hover:decoration-accent";

/**
 * "Retkeile Suomessa": plain text links in three columns. Parks and regions
 * open /suunnittele with the area as the search centre; routes open their page.
 */
export async function ExploreFinland({ config }: { config: AppConfig["home"] }) {
  const t = await getTranslations("home.explore");
  const [parks, routes] = await Promise.all([getParksWithRoutes(), getTopRoutes(config)]);
  const columns = [
    {
      title: t("parks"),
      links: parks.map((p) => ({ key: p.name, label: p.name, href: planHref(p.name, p.lat, p.lon, config.exploreParkDriveTimeMin) })),
    },
    {
      title: t("regions"),
      links: regions.toSorted((a, b) => compareFi(a.name, b.name)).map((r) => ({
        key: r.name,
        label: r.name,
        href: planHref(r.name, r.lat, r.lon, r.driveTimeMin ?? config.exploreRegionDriveTimeMin),
      })),
    },
    { title: t("routes"), links: routes.map((r) => ({ key: r.slug, label: r.name, href: `/reitit/${r.slug}` })) },
  ].filter((c) => c.links.length > 0);

  return (
    <section aria-labelledby="retkeile-suomessa" className="page-wrap py-16 md:py-20">
      <h2 id="retkeile-suomessa" className="font-heading text-[clamp(1.5rem,3.2vw,2.25rem)] font-extrabold leading-[1.05]">
        {t("title")}
      </h2>
      <div className="mt-8 grid gap-10 md:grid-cols-3 md:gap-8">
        {columns.map((c) => (
          <div key={c.title}>
            <h3 className="border-b border-line pb-2 text-sm font-semibold text-mist">{c.title}</h3>
            <ul className="mt-3">
              {c.links.map((l) => (
                <li key={l.key}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
