"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { SearchBox } from "@/components/search/search-box";
import { FilterChips, FilterPanel } from "@/components/search/search-filters";
import { SearchResults } from "@/components/search/search-results";
import { useTripSearch, type SearchClientConfig } from "@/components/search/use-trip-search";
import { toSearchParams } from "@/lib/search/filters";

/** Home page search: AI text box and filters in the hero, result cards below. */
export function HomeSearch({ config }: { config: SearchClientConfig }) {
  const t = useTranslations("search");
  const search = useTripSearch(config);
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mx-auto mt-10 flex w-full max-w-[760px] flex-col gap-4">
        <SearchBox search={search} />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="home-filters"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-10 items-center gap-2 border border-line-strong bg-night/60 px-4 text-sm font-medium text-mist hover:border-mist hover:text-snow"
          >
            {t("filters")}
            <span aria-hidden="true">{open ? "−" : "+"}</span>
          </button>
          <FilterChips search={search} />
        </div>
        {open && (
          <div className="border border-line bg-forest/90 p-5">
            <FilterPanel search={search} id="home-filters" />
          </div>
        )}
        {!search.active && <p className="text-sm text-stone">{t("start")}</p>}
      </div>
      {search.active && (
        <div className="mx-auto mt-12 w-full max-w-[1200px] text-left">
          <SearchResults
            search={search}
            layout="grid"
            mapHrefFor={(r) => `/kartta?${toSearchParams({ ...search.filters, route: r.slug }).toString()}`}
          />
        </div>
      )}
    </>
  );
}
