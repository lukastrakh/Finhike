"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { TripSearch } from "@/components/search/use-trip-search";

/** Free-text AI search. The text stays in the URL (q) so it is shown again on return. */
export function SearchBox({ search, size = "large" }: { search: TripSearch; size?: "large" | "compact" }) {
  const t = useTranslations("search");
  // Local draft; re-synced from the URL when it changes (back button, shared link).
  const [draft, setDraft] = useState(search.filters.q ?? "");
  const [syncedQ, setSyncedQ] = useState(search.filters.q);
  if (syncedQ !== search.filters.q) {
    setSyncedQ(search.filters.q);
    setDraft(search.filters.q ?? "");
  }

  const large = size === "large";
  return (
    <form
      role="search"
      aria-label={t("label")}
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        void search.submitQuery(draft);
      }}
    >
      <label htmlFor={`trip-q-${size}`} className="sr-only">
        {t("inputLabel")}
      </label>
      <div className="flex w-full border border-line-strong bg-night/80 focus-within:border-snow">
        <input
          id={`trip-q-${size}`}
          type="search"
          value={draft}
          maxLength={search.config.queryMaxChars}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("placeholder")}
          className={`min-w-0 flex-1 bg-transparent px-4 text-snow placeholder:text-stone focus:outline-none ${
            large ? "min-h-16 text-base md:px-6 md:text-lg" : "min-h-12 text-sm"
          }`}
        />
        <button
          type="submit"
          disabled={search.pending || !draft.trim()}
          className={`shrink-0 bg-ember font-semibold text-ink hover:bg-snow disabled:cursor-not-allowed disabled:opacity-60 ${
            large ? "min-h-16 px-6 text-base md:px-8" : "min-h-12 px-4 text-sm"
          }`}
        >
          {search.pending ? t("submitting") : t("submit")}
        </button>
      </div>
      {search.notice && (
        <p role="status" className="mt-3 border-l-2 border-ember pl-3 text-left text-sm leading-relaxed text-mist">
          {t(search.notice)}
        </p>
      )}
    </form>
  );
}
