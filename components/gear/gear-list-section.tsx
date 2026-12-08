"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState, type FormEvent } from "react";

export type GearFormConfig = {
  maxAdults: number;
  maxChildren: number;
  /** Upper end of the target row count, for the progress bar. */
  itemsTarget: number;
  maxStartDaysAhead: number;
  forecastDays: number;
  dailyLimit: number;
};

const experienceLevels = ["first_time", "some", "experienced"] as const;
type Experience = (typeof experienceLevels)[number];

const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" });
const plusDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Gear list band of the route page: the "Tee varustelista" button opens the
 * form (start date, group, experience). The API streams progress as
 * NDJSON; the finished list opens at /varustelista/[token].
 */
export function GearListSection({
  slug,
  nights,
  title,
  text,
  config,
}: {
  slug: string;
  nights: number | null;
  title: string;
  text: string;
  config: GearFormConfig;
}) {
  const t = useTranslations("gear");
  const tr = useTranslations("route");
  const [open, setOpen] = useState(false);

  return (
    <section id="varustelista" className="relative scroll-mt-20 overflow-hidden border-t border-line print:hidden">
      <div aria-hidden="true" className="aurora-glow-band pointer-events-none absolute inset-0" />
      <div className="relative mx-auto max-w-[1200px] px-5 py-14 md:px-8 md:py-20">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-[560px]">
            <h2 className="font-heading text-[clamp(1.5rem,3.5vw,2.5rem)] font-extrabold uppercase leading-[1.02]">{title}</h2>
            <p className="mt-4 leading-relaxed text-mist">{text}</p>
          </div>
          {!open && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="varustelista-lomake"
              className="inline-flex min-h-16 w-full items-center justify-center bg-ember px-10 font-heading text-base font-extrabold uppercase tracking-wide text-ink hover:bg-snow md:w-auto md:text-lg"
            >
              {tr("makeGearList")} →
            </button>
          )}
        </div>
        {open && (
          <GearForm
            slug={slug}
            nights={nights}
            config={config}
            onCancel={() => setOpen(false)}
            t={t}
          />
        )}
      </div>
    </section>
  );
}

function GearForm({
  slug,
  nights,
  config,
  onCancel,
  t,
}: {
  slug: string;
  nights: number | null;
  config: GearFormConfig;
  onCancel: () => void;
  t: ReturnType<typeof useTranslations<"gear">>;
}) {
  const id = useId();
  const router = useRouter();
  const [today] = useState(() => localDate.format(new Date()));
  const [startDate, setStartDate] = useState(() => plusDays(today, 7));
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [dog, setDog] = useState(false);
  const [experience, setExperience] = useState<Experience>("some");
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!startDate || startDate < today) {
      setError(t("errorBadDate"));
      return;
    }
    setBusy(true);
    setItems(0);
    setSeconds(0);
    setError(null);
    try {
      const res = await fetch("/api/varustelista", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, nights, startDate, adults, children, dog, experience }),
      });
      const body = await readResult(res, setItems);
      if (body.status === "stored" && body.token) {
        router.push(`/varustelista/${body.token}`);
        return;
      }
      setError(
        body.status === "rate_limited"
          ? t("errorRateLimited", { limit: config.dailyLimit })
          : body.status === "not_found"
            ? t("errorNotFound")
            : body.status === "bad_date"
              ? t("errorBadDate")
              : t("errorFailed"),
      );
    } catch {
      setError(t("errorFailed"));
    }
    setBusy(false);
  }

  const field = "eyebrow mb-2 block text-[0.6875rem] text-stone";
  return (
    <form id="varustelista-lomake" onSubmit={submit} className="mt-10 border border-line-strong bg-forest/90 p-5 md:p-8" aria-busy={busy}>
      <h3 className="font-heading text-lg font-extrabold uppercase tracking-wide">{t("formTitle")}</h3>
      <p className="mt-2 text-sm text-mist">{t("formIntro")}</p>

      <fieldset disabled={busy} className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <label htmlFor={`${id}-date`} className={field}>
            {t("startDate")}
          </label>
          <input
            id={`${id}-date`}
            type="date"
            required
            value={startDate}
            min={today}
            max={plusDays(today, config.maxStartDaysAhead)}
            onChange={(e) => setStartDate(e.target.value)}
            aria-describedby={`${id}-date-hint`}
            className="min-h-12 w-full border border-line-strong bg-night px-3 text-snow [color-scheme:dark] focus:border-snow focus:outline-none"
          />
          <p id={`${id}-date-hint`} className="mt-2 text-xs leading-relaxed text-stone">
            {t("startDateHint", { days: config.forecastDays })}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <Stepper label={t("adults")} value={adults} min={1} max={config.maxAdults} onChange={setAdults} t={t} />
          <Stepper label={t("children")} value={children} min={0} max={config.maxChildren} onChange={setChildren} t={t} />
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-snow">
            <input type="checkbox" checked={dog} onChange={(e) => setDog(e.target.checked)} className="size-5 accent-[var(--color-ember)]" />
            {t("dog")}
          </label>
        </div>

        <fieldset className="min-w-0">
          <legend className={field}>{t("experience")}</legend>
          <div className="flex flex-wrap gap-2">
            {experienceLevels.map((level) => (
              <label
                key={level}
                className={`inline-flex min-h-11 cursor-pointer items-center border px-4 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ember ${
                  experience === level ? "border-snow bg-snow text-ink" : "border-line-strong text-mist hover:border-mist hover:text-snow"
                }`}
              >
                <input
                  type="radio"
                  name={`${id}-experience`}
                  value={level}
                  checked={experience === level}
                  onChange={() => setExperience(level)}
                  className="sr-only"
                />
                {t(`experienceLevels.${level}`)}
              </label>
            ))}
          </div>
        </fieldset>

      </fieldset>

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-14 items-center justify-center bg-ember px-10 font-heading text-base font-extrabold uppercase tracking-wide text-ink hover:bg-snow disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? t("working") : t("submit")}
        </button>
        {!busy && (
          <button type="button" onClick={onCancel} className="min-h-11 px-2 text-sm text-mist underline-offset-4 hover:text-snow hover:underline">
            {t("cancel")}
          </button>
        )}
      </div>
      <div role="status" aria-live="polite" className="mt-4 text-sm">
        {busy && (
          <div className="max-w-md">
            <p className="flex items-center gap-3 text-mist">
              <span aria-hidden="true" className="inline-block size-2.5 animate-pulse bg-aurora" />
              {items > 0 ? t("workingItems", { count: items }) : t("workingHint")}
              <span className="ml-auto tabular-nums text-stone">{t("workingSeconds", { seconds })}</span>
            </p>
            <div aria-hidden="true" className="mt-3 h-1 bg-line">
              <div className="h-full bg-aurora transition-[width] duration-500" style={{ width: `${Math.min(100, (items / config.itemsTarget) * 100)}%` }} />
            </div>
          </div>
        )}
        {error && <p className="text-ember">{error}</p>}
      </div>
    </form>
  );
}

type ApiResult = { type?: string; status?: string; token?: string };

/**
 * Reads the NDJSON stream of /api/varustelista: progress lines update the
 * row count, the last "result" line (or a plain JSON error body) is returned.
 */
async function readResult(res: Response, onItems: (n: number) => void): Promise<ApiResult> {
  if (!res.body || !res.headers.get("content-type")?.includes("ndjson")) {
    return (await res.json().catch(() => ({}))) as ApiResult;
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let result: ApiResult = {};
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line) as ApiResult & { items?: number };
        if (msg.type === "progress" && typeof msg.items === "number") onItems(msg.items);
        else result = msg;
      } catch {
        // ignore a broken line; the result line decides
      }
    }
    if (done) return result;
  }
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  t,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  t: ReturnType<typeof useTranslations<"gear">>;
}) {
  const btn = "flex size-12 items-center justify-center text-xl text-snow hover:bg-canopy disabled:opacity-30";
  return (
    <div role="group" aria-label={label}>
      <span className="eyebrow mb-2 block text-[0.6875rem] text-stone" aria-hidden="true">
        {label}
      </span>
      <div className="flex items-center border border-line-strong">
        <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={t("less", { label })}>
          −
        </button>
        <output className="w-10 text-center font-heading text-lg font-extrabold tabular-nums" aria-live="polite">
          {value}
        </output>
        <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t("more", { label })}>
          +
        </button>
      </div>
    </div>
  );
}
