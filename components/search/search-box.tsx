"use client";

import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";

import type { TripSearch } from "@/components/search/use-trip-search";

/**
 * Free-text AI search: one line that grows with the text, and a button of
 * the same height. The button is always the full ember colour; pressing it
 * with an empty field focuses the field and shows a short hint instead.
 * The text stays in the URL (q) so it is shown again on return.
 */
export function SearchBox({
  search,
  size = "large",
  submitLabel,
}: {
  search: TripSearch;
  size?: "large" | "compact";
  submitLabel?: string;
}) {
  const t = useTranslations("search");
  const tp = useTranslations("plan");
  // Local draft; re-synced from the URL when it changes (back button, shared link).
  const [draft, setDraft] = useState(search.filters.q ?? "");
  const [syncedQ, setSyncedQ] = useState(search.filters.q);
  const [emptyHint, setEmptyHint] = useState(false);
  if (syncedQ !== search.filters.q) {
    setSyncedQ(search.filters.q);
    setDraft(search.filters.q ?? "");
  }

  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Grow with the text (one line when short).
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const large = size === "large";
  const id = `trip-q-${size}`;
  const hintId = `${id}-hint`;
  const submit = () => {
    if (search.pending) return;
    if (!draft.trim()) {
      setEmptyHint(true);
      fieldRef.current?.focus();
      return;
    }
    void search.submitQuery(draft);
  };

  return (
    <form
      role="search"
      aria-label={t("label")}
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t("inputLabel")}
      </label>
      <div className="flex w-full flex-col border border-line-strong bg-night/80 focus-within:border-snow sm:flex-row">
        <textarea
          ref={fieldRef}
          id={id}
          rows={1}
          value={draft}
          maxLength={search.config.queryMaxChars}
          aria-describedby={emptyHint ? hintId : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            if (emptyHint) setEmptyHint(false);
          }}
          onKeyDown={(e) => {
            // Enter searches, Shift+Enter makes a new line.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={t("placeholder")}
          className={`block min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-snow placeholder:text-stone focus:outline-none ${
            large ? "min-h-16 px-4 py-[1.125rem] text-base leading-7 md:px-6 md:text-lg" : "min-h-12 px-4 py-3 text-sm leading-6"
          }`}
        />
        <button
          type="submit"
          aria-busy={search.pending || undefined}
          className={`shrink-0 bg-ember font-semibold text-ink hover:bg-snow hover:text-night ${
            large ? "min-h-16 px-6 text-base md:px-8" : "min-h-12 px-4 text-sm"
          }`}
        >
          {search.pending ? t("submitting") : (submitLabel ?? t("submit"))}
        </button>
      </div>
      {emptyHint && (
        <p id={hintId} role="status" className="mt-3 border-l-2 border-accent pl-3 text-left text-sm leading-relaxed text-snow">
          {tp("emptyHint")}
        </p>
      )}
      {search.notice && (
        <p role="status" className="mt-3 border-l-2 border-accent pl-3 text-left text-sm leading-relaxed text-mist">
          {t(search.notice)}
        </p>
      )}
    </form>
  );
}
