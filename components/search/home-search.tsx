"use client";

import { SearchBox } from "@/components/search/search-box";
import { FilterBar } from "@/components/search/search-filters";
import { useTripSearch, type SearchClientConfig } from "@/components/search/use-trip-search";
import { planPath } from "@/config/site";

/**
 * Home page search in the hero: AI text box and the filter menus. A search
 * (or a filter choice) opens /suunnittele, where the results are shown.
 */
export function HomeSearch({ config }: { config: SearchClientConfig }) {
  const search = useTripSearch(config, { targetPath: planPath });
  return (
    <div className="mt-9 flex w-full max-w-[760px] flex-col gap-4">
      <SearchBox search={search} />
      <FilterBar search={search} id="home-filters" />
    </div>
  );
}
