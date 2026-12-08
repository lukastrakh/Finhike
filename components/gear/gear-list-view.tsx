"use client";

import Link from "next/link";
import { useFormatter, useTranslations, type DateTimeFormatOptions } from "next-intl";
import { useState, type ReactNode } from "react";

import { useTicks } from "@/components/gear/use-ticks";
import type { GearCategory, GearPerson } from "@/lib/ai/prompts/gear-list";
import type { GearItem, GearList, PartnerProduct } from "@/lib/gear/types";

/** Largest search duration value ("3+ nights"). */
const MAX_KESTO = 3;

type T = ReturnType<typeof useTranslations<"gear">>;
type F = ReturnType<typeof useFormatter>;
type DateOpts = DateTimeFormatOptions;

function personLabel(p: GearPerson, t: T): string {
  if (p.role === "dog") return t("persons.dog");
  return t(p.role === "adult" ? "persons.adult" : "persons.child", { n: Number(p.id.slice(1)) });
}

function weightText(g: number, t: T, format: F): string {
  return g < 1000
    ? t("weightG", { g: format.number(Math.round(g / 10) * 10) })
    : t("weightKg", { kg: format.number(g / 1000, { maximumFractionDigits: 1 }) });
}

/**
 * A gear list (SPEC "Varustelista"): checklist by category in three tiers
 * (optional items behind a disclosure), weights and the split within the
 * group, weather and tips. Partner products show under matching rows.
 * Print view = PDF.
 */
export function GearListView({
  list,
  shareUrl,
  partners,
}: {
  list: GearList;
  shareUrl: string;
  partners: Record<string, PartnerProduct>;
}) {
  const t = useTranslations("gear");
  const format = useFormatter();
  const { inputs, result } = list;
  const { ticks, toggle, clear } = useTicks(list.shareToken);
  // Official routes take their pace from the search duration (kesto = nights).
  const routeHref =
    inputs.route.kind === "official"
      ? `/reitit/${inputs.route.slug}?kesto=${Math.min(inputs.route.nights, MAX_KESTO)}`
      : `/reitit/${inputs.route.slug}`;
  const people = new Map(result.persons.map((p) => [p.id, personLabel(p, t)]));
  const isOptional = (i: GearItem) => i.priority === "optional";
  const mainItems = result.categories.flatMap((c) => c.items.filter((i) => !isOptional(i)));
  const optional = result.categories
    .map((c) => ({ id: c.id, items: c.items.filter(isOptional) }))
    .filter((c) => c.items.length > 0);
  const optionalCount = optional.reduce((a, c) => a + c.items.length, 0);
  const done = mainItems.filter((i) => ticks.has(i.id)).length;
  const row = (item: GearItem) => (
    <Item
      key={item.id}
      item={item}
      checked={ticks.has(item.id)}
      onToggle={() => toggle(item.id)}
      people={people}
      partner={partners[item.itemKey]}
      t={t}
      format={format}
    />
  );
  const date = (d: string, opts: DateOpts) => format.dateTime(new Date(`${d}T12:00:00Z`), { timeZone: "Europe/Helsinki", ...opts });

  const group = [
    t("groupAdults", { count: inputs.group.adults }),
    inputs.group.children ? t("groupChildren", { count: inputs.group.children }) : null,
    inputs.group.dog ? t("groupDog") : null,
  ].filter(Boolean);

  return (
    <div className="pb-16">
      {/* Header */}
      <header className="relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="aurora-glow pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-[1200px] px-5 pb-10 pt-8 md:px-8 md:pb-14 md:pt-12 print:p-0 print:pb-4">
          <Link href={routeHref} className="inline-flex min-h-11 items-center text-sm text-mist hover:text-ember print:hidden">
            {t("backToRoute")}
          </Link>
          <p className="eyebrow mt-4 text-aurora">{t("eyebrow")}</p>
          <h1 className="mt-3 max-w-[900px] font-heading text-[clamp(1.75rem,5vw,3.5rem)] font-extrabold uppercase leading-[1.02] [overflow-wrap:anywhere]">
            {inputs.route.title}
          </h1>
          <p className="mt-4 text-mist">
            {[
              date(inputs.startDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
              t("summaryDays", { count: inputs.route.days }),
              `${format.number(inputs.route.lengthKm, { maximumFractionDigits: 1 })} km`,
              group.join(", "),
              t(`experienceLevels.${inputs.experience}`),
            ].join(" · ")}
          </p>
          <div className="mt-6 flex flex-wrap gap-3 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-12 items-center bg-ember px-6 font-heading text-sm font-extrabold uppercase tracking-wide text-ink hover:bg-snow"
            >
              {t("print")}
            </button>
            <CopyLink url={shareUrl} t={t} />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 pt-10 md:px-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14 print:block print:pt-4">
        {/* Checklist */}
        <div className="min-w-0">
          <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between gap-4 border-b border-line bg-night/95 px-5 py-3 backdrop-blur md:mx-0 md:px-0 print:hidden">
            <p className="text-sm text-mist" aria-live="polite">
              <span className="font-heading font-extrabold text-snow">{t("progress", { done, total: mainItems.length })}</span>
            </p>
            {done > 0 && (
              <button type="button" onClick={clear} className="min-h-10 px-2 text-sm text-stone underline-offset-4 hover:text-snow hover:underline">
                {t("clearTicks")}
              </button>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-10 print:mt-2 print:gap-5">
            {result.categories.map((c) => {
              const items = c.items.filter((i) => !isOptional(i));
              const weight = items.reduce((a, i) => a + (i.worn ? 0 : i.weightG * i.quantity), 0);
              if (!items.length && c.items.length) return null;
              return (
                <section key={c.id} aria-labelledby={`cat-${c.id}`}>
                  <CategoryHeading id={c.id} weight={weight} t={t} format={format} />
                  {items.length ? (
                    <ul className="divide-y divide-line">{items.map(row)}</ul>
                  ) : (
                    <p className="py-3 text-sm text-stone">{c.omittedReason}</p>
                  )}
                </section>
              );
            })}
          </div>

          {optionalCount > 0 && (
            <details className="group mt-12 border border-line bg-forest/60 print:hidden">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 font-heading text-base font-extrabold uppercase tracking-wide hover:bg-canopy [&::-webkit-details-marker]:hidden">
                <span>
                  {t("optionalTitle")} <span className="font-sans text-sm font-normal normal-case tracking-normal text-mist">({optionalCount})</span>
                </span>
                <span aria-hidden="true" className="text-xl text-mist transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="flex flex-col gap-8 px-5 pb-6 pt-2">
                <p className="text-sm text-mist">{t("optionalIntro")}</p>
                {optional.map((c) => (
                  <section key={c.id} aria-labelledby={`opt-${c.id}`}>
                    <CategoryHeading id={c.id} headingId={`opt-${c.id}`} t={t} format={format} small />
                    <ul className="divide-y divide-line">{c.items.map(row)}</ul>
                  </section>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Side: weather, weights, tips */}
        <aside className="flex flex-col gap-8 print:mt-10 print:block">
          <Weather list={list} t={t} format={format} date={date} />

          <Panel title={t("weightTitle")}>
            <p className="font-heading text-4xl font-extrabold tabular-nums text-ember">{weightText(result.totals.packG, t, format)}</p>
            <p className="mt-1 text-sm text-mist">{t("packTotal")}</p>
            <h3 className="eyebrow mt-6 text-[0.6875rem] text-stone">{t("perPerson")}</h3>
            <ul className="mt-3 flex flex-col gap-3">
              {result.persons.map((p) => {
                const g = result.totals.byPerson[p.id] ?? 0;
                const max = Math.max(...Object.values(result.totals.byPerson), 1);
                return (
                  <li key={p.id} className="text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-snow">{people.get(p.id)}</span>
                      <span className="tabular-nums text-mist">{weightText(g, t, format)}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 bg-canopy print:hidden" aria-hidden="true">
                      <div className="h-full bg-ember" style={{ width: `${(g / max) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
            {result.totals.wornG > 0 && <p className="mt-5 text-xs leading-relaxed text-stone">{t("wornExtra", { weight: weightText(result.totals.wornG, t, format) })}</p>}
          </Panel>

          {result.tips.length > 0 && (
            <Panel title={t("tipsTitle")}>
              <ol className="flex flex-col gap-4">
                {result.tips.map((tip, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed text-mist">
                    <span aria-hidden="true" className="font-heading font-extrabold text-ember">
                      {i + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </aside>
      </div>

      <footer className="mx-auto mt-14 max-w-[1200px] px-5 md:px-8">
        <p className="border-l-2 border-ember pl-4 text-sm font-medium text-snow">{t("disclaimer")}</p>
        <p className="mt-3 text-xs text-stone">
          {t("aiMade")} · {t("createdAt", { date: format.dateTime(new Date(list.createdAt), { dateStyle: "medium", timeZone: "Europe/Helsinki" }) })}
        </p>
        <p className="mt-2 hidden text-xs print:block">{shareUrl}</p>
      </footer>
    </div>
  );
}

function CategoryHeading({
  id,
  headingId = `cat-${id}`,
  weight = 0,
  small = false,
  t,
  format,
}: {
  id: GearCategory;
  headingId?: string;
  weight?: number;
  small?: boolean;
  t: T;
  format: F;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-2 break-after-avoid">
      <h2 id={headingId} className={`font-heading font-extrabold uppercase tracking-wide ${small ? "text-sm text-mist" : "text-lg"}`}>
        {t(`categories.${id}`)}
      </h2>
      {weight > 0 && <span className="shrink-0 text-sm tabular-nums text-stone">{weightText(weight, t, format)}</span>}
    </div>
  );
}

function Item({
  item,
  checked,
  onToggle,
  people,
  partner,
  t,
  format,
}: {
  item: GearItem;
  checked: boolean;
  onToggle: () => void;
  people: Map<string, string>;
  partner: PartnerProduct | undefined;
  t: T;
  format: F;
}) {
  const counted = item.carriers.some((c) => c.quantity > 1);
  const carriers = item.carriers
    .map((c) => (counted ? t("carrierCount", { name: people.get(c.person) ?? c.person, count: c.quantity }) : people.get(c.person)))
    .join(", ");
  return (
    <li className="break-inside-avoid">
      <label className="flex cursor-pointer gap-4 py-3.5 print:gap-2 print:py-1 print:text-sm">
        <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5 size-5 shrink-0 accent-[var(--color-ember)] print:size-3.5" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className={`font-medium ${checked ? "text-stone line-through" : "text-snow"}`}>
              {item.name}
              {item.quantity > 1 && <span className="font-normal text-mist"> × {item.quantity}</span>}
            </span>
            <span className="shrink-0 text-sm tabular-nums text-stone">
              {item.weightG > 0 && weightText(item.weightG * item.quantity, t, format)}
            </span>
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-2 print:mt-0">
            {item.priority === "essential" && (
              <span className="border border-ember/60 px-1.5 py-px text-[0.6875rem] font-semibold uppercase tracking-wider text-ember">
                {t("priority.essential")}
              </span>
            )}
            {item.priority === "recommended" && (
              <span className="border border-line-strong px-1.5 py-px text-[0.6875rem] font-semibold uppercase tracking-wider text-mist">
                {t("priority.recommended")}
              </span>
            )}
            {item.worn && (
              <span className="border border-line-strong px-1.5 py-px text-[0.6875rem] font-semibold uppercase tracking-wider text-mist">{t("worn")}</span>
            )}
            {!item.worn && carriers && <span className="text-xs text-stone">{t("carriedBy", { names: carriers })}</span>}
          </span>
          {item.note && <span className="mt-1 block text-sm leading-relaxed text-mist print:mt-0 print:text-xs">{item.note}</span>}
        </span>
      </label>
      {partner && <PartnerCard product={partner} t={t} format={format} />}
    </li>
  );
}

/** A partner product under a list row. The link counts the click server-side. */
function PartnerCard({ product, t, format }: { product: PartnerProduct; t: T; format: F }) {
  return (
    <a
      href={`/api/kumppani/${product.id}`}
      rel="sponsored noopener"
      target="_blank"
      className="mb-3.5 ml-9 flex max-w-md items-center gap-3 border border-line bg-forest p-2.5 pr-4 hover:border-mist print:hidden"
    >
      {product.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- partner images come from arbitrary hosts
        <img src={product.imageUrl} alt="" width={48} height={48} loading="lazy" className="size-12 shrink-0 bg-night object-contain" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.625rem] font-semibold uppercase tracking-wider text-stone">{t("partnerLabel")}</span>
        <span className="block truncate text-sm text-snow">{product.productName}</span>
        <span className="block text-xs text-mist">
          {product.priceEur != null && <>{format.number(product.priceEur, { style: "currency", currency: "EUR" })} · </>}
          {product.partner}
        </span>
      </span>
      <span aria-hidden="true" className="text-mist">
        ↗
      </span>
    </a>
  );
}

function Weather({
  list,
  t,
  format,
  date,
}: {
  list: GearList;
  t: T;
  format: F;
  date: (d: string, o: DateOpts) => string;
}) {
  const w = list.inputs.weather;
  const month = format.dateTime(new Date(Date.UTC(2026, w.month - 1, 15)), { month: "long", timeZone: "UTC" });
  const n = (v: number) => format.number(v, { maximumFractionDigits: 1 });
  return (
    <Panel title={t("weatherTitle")}>
      {w.forecast && (
        <>
          <p className="text-sm text-mist">{t("weatherForecast")}</p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-[0.6875rem] uppercase tracking-wider text-stone">
                <th scope="col" className="pb-2 font-semibold">{t("forecastDay")}</th>
                <th scope="col" className="pb-2 font-semibold">{t("forecastTemp")}</th>
                <th scope="col" className="pb-2 text-right font-semibold">{t("forecastRain")}</th>
                <th scope="col" className="pb-2 text-right font-semibold">{t("forecastWind")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {w.forecast.map((d) => (
                <tr key={d.date}>
                  <th scope="row" className="py-2 text-left font-normal text-snow">{date(d.date, { weekday: "short", day: "numeric", month: "numeric" })}</th>
                  <td className="py-2 text-snow">{t("tempRange", { min: n(d.minC), max: n(d.maxC) })}</td>
                  <td className="py-2 text-right text-lake">{t("rainMm", { mm: n(d.precipMm) })}</td>
                  <td className="py-2 text-right text-mist">{t("windMs", { ms: n(d.windMaxMs) })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3 className={`text-sm font-semibold text-snow ${w.forecast ? "mt-5" : ""}`}>
        {t("weatherTypicalTitle", { month, region: t(`regions.${w.region}`) })}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-mist">
        {t("weatherTypical", { max: n(w.typical.maxC), min: n(w.typical.minC), precip: n(w.typical.precipMm), daylight: n(w.typical.daylightH) })}{" "}
        {w.typical.daylightH === 0 && t("weatherPolarNight")} {t(`snow.${w.typical.snow}`)}
      </p>
      {w.forecastFailed && <p className="mt-3 text-sm text-ember">{t("forecastFailed")}</p>}
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-line bg-forest p-5 md:p-6 print:mb-6 print:border-0 print:p-0">
      <h2 className="eyebrow mb-4 text-aurora">{title}</h2>
      {children}
    </section>
  );
}

function CopyLink({ url, t }: { url: string; t: T }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
        className="inline-flex min-h-12 items-center border border-line-strong px-6 text-sm font-medium text-snow hover:border-snow"
      >
        {t("copyLink")}
      </button>
      <span role="status" className="text-sm text-aurora">
        {state === "copied" ? t("copied") : state === "failed" ? t("copyFailed") : ""}
      </span>
    </div>
  );
}
