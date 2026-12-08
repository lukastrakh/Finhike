"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { geolocate, type TripSearch } from "@/components/search/use-trip-search";
import {
  difficultyOptions,
  nightOptions,
  overnightOptions,
  seasonOptions,
  shapeOptions,
  type SearchFilters,
} from "@/lib/search/filters";

function useDriveLabel() {
  const t = useTranslations("search");
  return (d: number | "all") =>
    d === "all"
      ? t("wholeFinland")
      : d % 60 === 0
        ? t("driveTimeHours", { hours: d / 60 })
        : t("driveTimeMinutes", { minutes: d });
}

function toggle<T>(list: T[] | undefined, value: T): T[] | undefined {
  const set = new Set(list ?? []);
  if (set.has(value)) set.delete(value);
  else set.add(value);
  return set.size ? [...set] : undefined;
}

/** Active filters as removable chips (SPEC: AI output shown as editable chips). */
export function FilterChips({ search }: { search: TripSearch }) {
  const t = useTranslations("search");
  const td = useTranslations("difficulty");
  const driveLabel = useDriveLabel();
  const f = search.filters;
  const set = (patch: Partial<SearchFilters>) => search.setFilters({ ...f, ...patch, route: undefined });

  const chips: { key: string; label: string; remove: () => void }[] = [];
  if (f.nights !== undefined) chips.push({ key: "n", label: t(`nights.${f.nights}`), remove: () => set({ nights: undefined }) });
  if (f.difficulty) chips.push({ key: "d", label: td(f.difficulty), remove: () => set({ difficulty: undefined }) });
  for (const o of f.overnight ?? [])
    chips.push({ key: `o-${o}`, label: t(`overnightOptions.${o}`), remove: () => set({ overnight: toggle(f.overnight, o) }) });
  if (f.lat !== undefined || f.place) {
    const place = f.place ?? t("myLocation");
    const drive = f.driveTime ?? null;
    chips.push({
      key: "p",
      label: drive === null ? place : t("near", { place, drive: driveLabel(drive) }),
      remove: () => set({ place: undefined, lat: undefined, lon: undefined, driveTime: undefined }),
    });
  } else if (f.driveTime !== undefined) {
    chips.push({ key: "p", label: driveLabel(f.driveTime), remove: () => set({ driveTime: undefined }) });
  }
  for (const s of f.shapes ?? [])
    chips.push({ key: `s-${s}`, label: t(`shapes.${s}`), remove: () => set({ shapes: toggle(f.shapes, s) }) });
  if (f.season) chips.push({ key: "se", label: t(`seasons.${f.season}`), remove: () => set({ season: undefined }) });
  if (f.minScore)
    chips.push({ key: "sc", label: t("minScoreValue", { score: f.minScore }), remove: () => set({ minScore: undefined }) });
  if (f.nearWater) chips.push({ key: "w", label: t("nearWaterChip"), remove: () => set({ nearWater: undefined }) });
  if (f.protectedArea)
    chips.push({ key: "pa", label: t("protectedAreaChip"), remove: () => set({ protectedArea: undefined }) });

  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={t("activeFilters")} role="group">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={c.remove}
          aria-label={t("removeFilter", { label: c.label })}
          className="inline-flex min-h-10 items-center gap-2 border border-aurora/50 bg-aurora/10 px-3 text-sm text-snow hover:border-aurora"
        >
          {c.label}
          <span aria-hidden="true" className="text-base leading-none text-aurora">
            ×
          </span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => search.setFilters({})}
        className="min-h-10 px-2 text-sm text-stone underline-offset-4 hover:text-snow hover:underline"
      >
        {t("clearAll")}
      </button>
    </div>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="eyebrow mb-2 text-[0.6875rem] text-stone">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-2 border px-3 text-sm ${
        on ? "border-snow bg-snow text-ink" : "border-line-strong text-mist hover:border-mist hover:text-snow"
      }`}
    >
      {children}
    </button>
  );
}

const difficultyDot: Record<(typeof difficultyOptions)[number], string> = {
  easy: "bg-difficulty-easy",
  moderate: "bg-difficulty-moderate",
  hard: "bg-difficulty-hard",
};

/** All filters, editable by hand (basic ones first, the rest behind "Lisäsuodattimet"). */
export function FilterPanel({ search, id }: { search: TripSearch; id: string }) {
  const t = useTranslations("search");
  const td = useTranslations("difficulty");
  const driveLabel = useDriveLabel();
  const f = search.filters;
  const set = (patch: Partial<SearchFilters>) => search.setFilters({ ...f, ...patch, route: undefined });

  const [placeDraft, setPlaceDraft] = useState("");
  const [placeState, setPlaceState] = useState<"idle" | "busy" | "notFound" | "error" | "locating" | "denied">("idle");
  const [score, setScore] = useState<number | null>(null);
  const shownScore = score ?? f.minScore ?? 0;
  const commitScore = () => {
    if (score === null) return;
    set({ minScore: score || undefined });
    setScore(null);
  };

  const setPlace = async () => {
    const q = placeDraft.trim();
    if (!q) return;
    setPlaceState("busy");
    try {
      const res = await fetch(`/api/haku/paikka?q=${encodeURIComponent(q)}`);
      if (res.status === 404) return setPlaceState("notFound");
      if (!res.ok) return setPlaceState("error");
      const p = (await res.json()) as { label: string; lat: number; lon: number };
      setPlaceState("idle");
      setPlaceDraft("");
      set({ place: p.label, lat: p.lat, lon: p.lon, driveTime: f.driveTime === "all" ? undefined : f.driveTime });
    } catch {
      setPlaceState("error");
    }
  };

  const locate = async () => {
    setPlaceState("locating");
    const pos = await geolocate(search.config.geolocationTimeoutMs);
    if (!pos) return setPlaceState("denied");
    setPlaceState("idle");
    set({ place: undefined, lat: pos.lat, lon: pos.lon, driveTime: f.driveTime === "all" ? undefined : f.driveTime });
  };

  const hasCentre = f.lat !== undefined || Boolean(f.place);

  return (
    <div id={id} className="flex flex-col gap-5 text-left">
      <Group legend={t("duration")}>
        {nightOptions.map((n) => (
          <Option key={n} on={f.nights === n} onClick={() => set({ nights: f.nights === n ? undefined : n })}>
            {t(`nights.${n}`)}
          </Option>
        ))}
      </Group>

      <Group legend={t("difficulty")}>
        {difficultyOptions.map((d) => (
          <Option key={d} on={f.difficulty === d} onClick={() => set({ difficulty: f.difficulty === d ? undefined : d })}>
            <span aria-hidden="true" className={`inline-block size-2.5 ${difficultyDot[d]}`} />
            {td(d)}
          </Option>
        ))}
      </Group>

      <Group legend={t("overnight")}>
        {overnightOptions.map((o) => (
          <Option key={o} on={Boolean(f.overnight?.includes(o))} onClick={() => set({ overnight: toggle(f.overnight, o) })}>
            {t(`overnightOptions.${o}`)}
          </Option>
        ))}
      </Group>

      <fieldset className="min-w-0">
        <legend className="eyebrow mb-2 text-[0.6875rem] text-stone">{t("distance")}</legend>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void setPlace();
          }}
        >
          <label htmlFor={`${id}-place`} className="sr-only">
            {t("placeLabel")}
          </label>
          <div className="flex min-w-0 flex-1 basis-56 border border-line-strong focus-within:border-snow">
            <input
              id={`${id}-place`}
              value={placeDraft}
              onChange={(e) => setPlaceDraft(e.target.value)}
              placeholder={hasCentre ? (f.place ?? t("myLocation")) : t("placePlaceholder")}
              maxLength={search.config.queryMaxChars}
              className="min-h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-snow placeholder:text-stone focus:outline-none"
            />
            <button
              type="submit"
              disabled={!placeDraft.trim() || placeState === "busy"}
              className="min-h-10 shrink-0 border-l border-line-strong px-3 text-sm text-mist hover:text-snow disabled:opacity-50"
            >
              {t("placeSubmit")}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void locate()}
            className="min-h-10 border border-line-strong px-3 text-sm text-mist hover:border-mist hover:text-snow"
          >
            {placeState === "locating" ? t("locating") : t("useMyLocation")}
          </button>
        </form>
        {(placeState === "notFound" || placeState === "error" || placeState === "denied") && (
          <p role="status" className="mt-2 text-sm text-ember">
            {placeState === "notFound"
              ? t("placeNotFound", { place: placeDraft.trim() })
              : placeState === "error"
                ? t("placeError")
                : t("locationDenied")}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("driveTime")}>
          {search.config.driveTimesMin.map((m) => (
            <Option key={m} on={f.driveTime === m} onClick={() => set({ driveTime: f.driveTime === m ? undefined : m })}>
              {driveLabel(m)}
            </Option>
          ))}
          <Option
            on={f.driveTime === "all"}
            onClick={() => set({ driveTime: f.driveTime === "all" ? undefined : "all" })}
          >
            {driveLabel("all")}
          </Option>
        </div>
      </fieldset>

      <details className="group border-t border-line pt-4" open={Boolean(f.shapes || f.season || f.minScore || f.nearWater || f.protectedArea)}>
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-medium text-mist hover:text-snow">
          {t("moreFilters")}
          <span aria-hidden="true" className="text-stone transition-transform group-open:rotate-45">
            +
          </span>
        </summary>
        <div className="mt-4 flex flex-col gap-5">
          <Group legend={t("shape")}>
            {shapeOptions.map((s) => (
              <Option key={s} on={Boolean(f.shapes?.includes(s))} onClick={() => set({ shapes: toggle(f.shapes, s) })}>
                {t(`shapes.${s}`)}
              </Option>
            ))}
          </Group>
          <Group legend={t("season")}>
            {seasonOptions.map((s) => (
              <Option key={s} on={f.season === s} onClick={() => set({ season: f.season === s ? undefined : s })}>
                {t(`seasons.${s}`)}
              </Option>
            ))}
          </Group>
          <div>
            <label htmlFor={`${id}-score`} className="eyebrow mb-2 flex justify-between text-[0.6875rem] text-stone">
              <span>{t("minScore")}</span>
              <span className="text-snow">{shownScore ? t("minScoreValue", { score: shownScore }) : t("minScoreAny")}</span>
            </label>
            <input
              id={`${id}-score`}
              type="range"
              min={0}
              max={100}
              step={search.config.minScoreStep}
              value={shownScore}
              onChange={(e) => setScore(Number(e.target.value))}
              onPointerUp={commitScore}
              onKeyUp={commitScore}
              onBlur={commitScore}
              className="w-full accent-[var(--color-ember)]"
            />
          </div>
          <div className="flex flex-col">
            {(
              [
                ["nearWater", t("nearWater")],
                ["protectedArea", t("protectedArea")],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-mist">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-ember)]"
                  checked={Boolean(f[k])}
                  onChange={() => set({ [k]: f[k] ? undefined : true })}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
