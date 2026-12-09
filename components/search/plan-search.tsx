"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { SearchBox } from "@/components/search/search-box";
import { FilterBar } from "@/components/search/search-filters";
import { SearchResults } from "@/components/search/search-results";
import { useTripSearch, type SearchClientConfig } from "@/components/search/use-trip-search";

const EXAMPLES = ["koli", "nuuksio", "tampere"] as const;

/**
 * /suunnittele: the search box, example searches as chips, the filter menus,
 * and below them either the example plans (before a search) or the results.
 */
export function PlanSearch({ config, examples }: { config: SearchClientConfig; examples: ReactNode }) {
  const t = useTranslations("plan");
  const search = useTripSearch(config);

  return (
    <>
      <div className="max-w-[1100px]">
        <SearchBox search={search} submitLabel={t("submit")} />
        <ul aria-label={t("examplesTitle")} className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((k) => (
            <li key={k}>
              <button
                type="button"
                onClick={() => !search.pending && void search.submitQuery(t(`examples.${k}`))}
                className="inline-flex min-h-10 items-center border border-line-strong px-3 text-sm text-snow hover:border-snow hover:bg-snow hover:text-night"
              >
                {t(`examples.${k}`)}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-5">
          <FilterBar search={search} id="plan-filters" />
        </div>
      </div>
      <div className="mt-10 md:mt-12">{search.active ? <SearchResults search={search} /> : examples}</div>
    </>
  );
}
