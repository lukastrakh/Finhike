"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { DifficultyMark } from "@/components/difficulty-mark";
import { ChevronIcon } from "@/components/nav/nav-icons";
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

type Setter = (patch: Partial<SearchFilters>) => void;

function useSetter(search: TripSearch): Setter {
  return (patch) => search.setFilters({ ...search.filters, ...patch, route: undefined });
}

/** Number of filters behind "Lisää". */
function moreCount(f: SearchFilters) {
  return (f.shapes?.length ?? 0) + (f.season ? 1 : 0) + (f.minScore ? 1 : 0) + (f.nearWater ? 1 : 0) + (f.protectedArea ? 1 : 0);
}

/** Labels of the five menus: the chosen value, or null when nothing is chosen. */
function useMenuLabels(f: SearchFilters) {
  const t = useTranslations("search");
  const td = useTranslations("difficulty");
  const driveLabel = useDriveLabel();
  const overnight = f.overnight ?? [];
  const more = moreCount(f);
  const hasCentre = f.lat !== undefined || Boolean(f.place);
  return {
    duration: f.nights !== undefined ? t(`nights.${f.nights}`) : null,
    difficulty: f.difficulty ? td(f.difficulty) : null,
    overnight: !overnight.length
      ? null
      : overnight.length <= 2
        ? overnight.map((o) => t(`overnightOptions.${o}`)).join(", ")
        : t("overnightMany", { count: overnight.length }),
    distance: hasCentre
      ? f.driveTime !== undefined
        ? t("near", { place: f.place ?? t("myLocation"), drive: driveLabel(f.driveTime) })
        : (f.place ?? t("myLocation"))
      : f.driveTime !== undefined
        ? driveLabel(f.driveTime)
        : null,
    more: more ? t("moreCount", { count: more }) : null,
    count:
      (f.nights !== undefined ? 1 : 0) +
      (f.difficulty ? 1 : 0) +
      overnight.length +
      (hasCentre || f.driveTime !== undefined ? 1 : 0) +
      more,
  };
}

/** One choice in a menu: a full-width row with a tick when chosen. */
function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center justify-between gap-4 px-3 text-left text-sm hover:bg-forest ${
        on ? "font-semibold text-snow" : "text-mist hover:text-snow"
      }`}
    >
      <span className="flex items-center gap-2.5">{children}</span>
      <span aria-hidden="true" className={`text-accent ${on ? "" : "invisible"}`}>
        ✓
      </span>
    </button>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="label-sm mb-1 px-3 text-stone">{legend}</legend>
      <div className="flex flex-col">{children}</div>
    </fieldset>
  );
}

function DurationChoices({ f, set, done }: { f: SearchFilters; set: Setter; done?: () => void }) {
  const t = useTranslations("search");
  return nightOptions.map((n) => (
    <Choice
      key={n}
      on={f.nights === n}
      onClick={() => {
        set({ nights: f.nights === n ? undefined : n });
        done?.();
      }}
    >
      {t(`nights.${n}`)}
    </Choice>
  ));
}

function DifficultyChoices({ f, set, done }: { f: SearchFilters; set: Setter; done?: () => void }) {
  const td = useTranslations("difficulty");
  return difficultyOptions.map((d) => (
    <Choice
      key={d}
      on={f.difficulty === d}
      onClick={() => {
        set({ difficulty: f.difficulty === d ? undefined : d });
        done?.();
      }}
    >
      <DifficultyMark level={d} />
      {td(d)}
    </Choice>
  ));
}

function OvernightChoices({ f, set }: { f: SearchFilters; set: Setter }) {
  const t = useTranslations("search");
  return overnightOptions.map((o) => (
    <Choice key={o} on={Boolean(f.overnight?.includes(o))} onClick={() => set({ overnight: toggle(f.overnight, o) })}>
      {t(`overnightOptions.${o}`)}
    </Choice>
  ));
}

/** Place (geocoded) or own location, and the drive time around it. */
function DistanceChoices({ search, f, set, id }: { search: TripSearch; f: SearchFilters; set: Setter; id: string }) {
  const t = useTranslations("search");
  const driveLabel = useDriveLabel();
  const [placeDraft, setPlaceDraft] = useState("");
  const [placeState, setPlaceState] = useState<"idle" | "busy" | "notFound" | "error" | "locating" | "denied">("idle");
  const hasCentre = f.lat !== undefined || Boolean(f.place);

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

  return (
    <div className="flex flex-col gap-4 px-3 pb-1">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void setPlace();
        }}
      >
        <label htmlFor={`${id}-place`} className="label-sm text-stone">
          {t("placeLabel")}
        </label>
        <div className="flex min-w-0 border border-line-strong focus-within:border-snow">
          <input
            id={`${id}-place`}
            value={placeDraft}
            onChange={(e) => setPlaceDraft(e.target.value)}
            placeholder={hasCentre ? (f.place ?? t("myLocation")) : t("placePlaceholder")}
            maxLength={search.config.queryMaxChars}
            className="min-h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-snow placeholder:text-stone focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-11 shrink-0 border-l border-line-strong px-4 text-sm font-medium text-snow hover:bg-forest"
          >
            {t("placeSubmit")}
          </button>
        </div>
        <button type="button" onClick={() => void locate()} className="min-h-11 self-start text-sm font-medium text-accent hover:text-snow">
          {placeState === "locating" ? t("locating") : t("useMyLocation")}
        </button>
        {(placeState === "notFound" || placeState === "error" || placeState === "denied") && (
          <p role="status" className="text-sm text-accent">
            {placeState === "notFound"
              ? t("placeNotFound", { place: placeDraft.trim() })
              : placeState === "error"
                ? t("placeError")
                : t("locationDenied")}
          </p>
        )}
      </form>
      <fieldset>
        <legend className="label-sm mb-2 text-stone">{t("driveTime")}</legend>
        <div className="flex flex-wrap gap-2">
          {[...search.config.driveTimesMin, "all" as const].map((m) => {
            const on = f.driveTime === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={on}
                onClick={() => set({ driveTime: on ? undefined : m })}
                className={`inline-flex min-h-10 items-center border px-3 text-sm ${
                  on ? "border-snow bg-snow text-night" : "border-line-strong text-mist hover:border-snow hover:text-snow"
                }`}
              >
                {driveLabel(m)}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

/** Shape, season, minimum score, water and protected area. */
function MoreChoices({ search, f, set, id }: { search: TripSearch; f: SearchFilters; set: Setter; id: string }) {
  const t = useTranslations("search");
  const [score, setScore] = useState<number | null>(null);
  const shownScore = score ?? f.minScore ?? 0;
  const commitScore = () => {
    if (score === null) return;
    set({ minScore: score || undefined });
    setScore(null);
  };
  return (
    <div className="flex flex-col gap-4">
      <Group legend={t("shape")}>
        {shapeOptions.map((s) => (
          <Choice key={s} on={Boolean(f.shapes?.includes(s))} onClick={() => set({ shapes: toggle(f.shapes, s) })}>
            {t(`shapes.${s}`)}
          </Choice>
        ))}
      </Group>
      <Group legend={t("season")}>
        {seasonOptions.map((s) => (
          <Choice key={s} on={f.season === s} onClick={() => set({ season: f.season === s ? undefined : s })}>
            {t(`seasons.${s}`)}
          </Choice>
        ))}
      </Group>
      <div className="px-3">
        <label htmlFor={`${id}-score`} className="label-sm mb-2 flex justify-between text-stone">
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
      <div className="flex flex-col px-3">
        {(
          [
            ["nearWater", t("nearWater")],
            ["protectedArea", t("protectedArea")],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-mist">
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
  );
}

/** Closes on outside click and Escape (focus back to the menu button). */
function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref]);
}

const menuButton = (active: boolean, open: boolean) =>
  `inline-flex min-h-11 items-center gap-2 whitespace-nowrap border px-4 text-sm font-medium ${
    active ? "border-snow bg-snow text-night" : `bg-night/60 text-snow hover:border-snow ${open ? "border-snow" : "border-line-strong"}`
  }`;

/** A filter menu: the button shows the chosen value; the choices open below it. */
function FilterMenu({
  name,
  value,
  wide = false,
  children,
}: {
  name: string;
  value: string | null;
  wide?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [close] = useState(() => () => setOpen(false));
  useDismiss(open, close, ref);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={value ? `${name}: ${value}` : undefined}
        onClick={() => setOpen((v) => !v)}
        className={menuButton(Boolean(value), open)}
      >
        {value ?? name}
        <ChevronIcon className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className={`absolute left-0 top-full z-30 mt-1 bg-canopy py-2 shadow-[0_12px_32px_rgb(0_0_0/0.22)] ${wide ? "w-80" : "min-w-56"}`}
      >
        {open && children(close)}
      </div>
    </div>
  );
}

/**
 * Filters as one row of menus under the search box (md and up): Kesto,
 * Vaikeus, Yöpyminen, Etäisyys, Lisää. Below md a "Suodattimet" button opens
 * the same choices in a sheet that rises from the bottom.
 */
export function FilterBar({ search, id }: { search: TripSearch; id: string }) {
  const t = useTranslations("search");
  const f = search.filters;
  const set = useSetter(search);
  const labels = useMenuLabels(f);
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const clear =
    labels.count > 0 ? (
      <button
        type="button"
        onClick={() => search.setFilters(f.q ? { q: f.q } : {})}
        className="min-h-11 px-2 text-sm text-mist underline underline-offset-4 hover:text-snow"
      >
        {t("clearAll")}
      </button>
    ) : null;

  return (
    <>
      <div role="group" aria-label={t("filters")} className="hidden flex-wrap items-center gap-2 md:flex">
        <FilterMenu name={t("duration")} value={labels.duration}>
          {(close) => <DurationChoices f={f} set={set} done={close} />}
        </FilterMenu>
        <FilterMenu name={t("difficulty")} value={labels.difficulty}>
          {(close) => <DifficultyChoices f={f} set={set} done={close} />}
        </FilterMenu>
        <FilterMenu name={t("overnight")} value={labels.overnight}>
          {() => <OvernightChoices f={f} set={set} />}
        </FilterMenu>
        <FilterMenu name={t("distance")} value={labels.distance} wide>
          {() => <DistanceChoices search={search} f={f} set={set} id={`${id}-menu`} />}
        </FilterMenu>
        <FilterMenu name={t("more")} value={labels.more} wide>
          {() => <MoreChoices search={search} f={f} set={set} id={`${id}-menu`} />}
        </FilterMenu>
        {clear}
      </div>

      <div className="flex flex-wrap items-center gap-2 md:hidden">
        <button
          type="button"
          aria-expanded={sheetOpen}
          aria-controls={`${id}-sheet`}
          onClick={() => setSheetOpen(true)}
          className={menuButton(labels.count > 0, sheetOpen)}
        >
          {labels.count ? t("filtersCount", { count: labels.count }) : t("filters")}
        </button>
        {clear}
      </div>
      {sheetOpen && <FilterSheet search={search} id={id} onClose={closeSheet} />}
    </>
  );
}

/** Mobile: all filters in a sheet over the page, rising from the bottom. */
function FilterSheet({ search, id, onClose }: { search: TripSearch; id: string; onClose: () => void }) {
  const t = useTranslations("search");
  const f = search.filters;
  const set = useSetter(search);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const section = (title: string, body: ReactNode) => (
    <section className="border-b border-line py-4">
      <h3 className="mb-1 px-3 text-sm font-semibold text-snow">{title}</h3>
      {body}
    </section>
  );

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        ref={ref}
        id={`${id}-sheet`}
        role="dialog"
        aria-modal="true"
        aria-label={t("filters")}
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col bg-canopy shadow-[0_-16px_40px_rgb(0_0_0/0.3)] focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-2">
          <h2 className="font-heading text-base font-extrabold">{t("filters")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("closeFilters")}
            className="flex min-h-11 min-w-11 items-center justify-center text-2xl text-mist hover:text-snow"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2">
          {section(t("duration"), <DurationChoices f={f} set={set} />)}
          {section(t("difficulty"), <DifficultyChoices f={f} set={set} />)}
          {section(t("overnight"), <OvernightChoices f={f} set={set} />)}
          {section(t("distance"), <DistanceChoices search={search} f={f} set={set} id={`${id}-sheet`} />)}
          {section(t("more"), <MoreChoices search={search} f={f} set={set} id={`${id}-sheet`} />)}
        </div>
        <div className="border-t border-line p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 w-full bg-ember text-sm font-semibold text-ink hover:bg-snow hover:text-night"
          >
            {t("showResults")}
          </button>
        </div>
      </div>
    </div>
  );
}
