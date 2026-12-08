"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

const W = 1000;
const H = 220;

/**
 * Elevation profile: area chart of [km, m] samples with day boundaries.
 * Pointer/keyboard shows the distance and elevation under the cursor.
 */
export function ElevationProfile({
  points,
  dayBreaksKm,
  totalKm,
  ascentM,
  minSpanM,
}: {
  points: [number, number][];
  dayBreaksKm: number[];
  totalKm: number;
  ascentM: number | null;
  minSpanM: number;
}) {
  const t = useTranslations("route");
  const format = useFormatter();
  const [active, setActive] = useState<number | null>(null);

  const geo = useMemo(() => {
    const zs = points.map((p) => p[1]);
    const min = Math.min(...zs);
    const max = Math.max(...zs);
    // Flat routes stay flat: the axis spans at least minSpanM, centred on the route.
    const span = Math.max(max - min, minSpanM);
    const mid = (min + max) / 2;
    const lo = Math.max(0, mid - span * 0.55);
    const hi = lo + span * 1.15;
    const xMax = Math.max(totalKm, points[points.length - 1]?.[0] ?? 0) || 1;
    const x = (km: number) => (km / xMax) * W;
    const y = (z: number) => H - ((z - lo) / (hi - lo)) * H;
    const line = points.map(([km, z], i) => `${i ? "L" : "M"}${x(km).toFixed(1)},${y(z).toFixed(1)}`).join("");
    const area = `${line}L${x(points[points.length - 1][0]).toFixed(1)},${H}L${x(points[0][0]).toFixed(1)},${H}Z`;
    return { min, max, x, y, line, area, xMax };
  }, [points, totalKm, minSpanM]);

  const pick = (clientX: number, rect: DOMRect) => {
    const km = ((clientX - rect.left) / rect.width) * geo.xMax;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i][0] - km) < Math.abs(points[best][0] - km)) best = i;
    setActive(best);
  };

  const fmtKm = (km: number) => format.number(km, { maximumFractionDigits: 1 });
  const cur = active !== null ? points[active] : null;

  return (
    <figure className="border border-line bg-forest/80 p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-3 text-xs text-stone">
        <span>{t("profileRange", { min: format.number(Math.round(geo.min)), max: format.number(Math.round(geo.max)) })}</span>
        <span aria-live="polite" className="font-medium text-snow">
          {cur ? t("profilePoint", { km: fmtKm(cur[0]), ele: format.number(cur[1]) }) : ""}
        </span>
      </div>
      <div
        className="relative mt-2 touch-none outline-none focus-visible:ring-2 focus-visible:ring-ember"
        tabIndex={0}
        role="img"
        aria-label={t("profileLabel", {
          min: format.number(Math.round(geo.min)),
          max: format.number(Math.round(geo.max)),
          ascent: format.number(ascentM ?? 0),
        })}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const step = Math.max(1, Math.round(points.length / 50));
          setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? 0) + (e.key === "ArrowRight" ? step : -step))));
        }}
        onBlur={() => setActive(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-40 w-full md:h-52" aria-hidden="true">
          <defs>
            <linearGradient id="profile-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-aurora)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--color-aurora)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={geo.area} fill="url(#profile-fill)" />
          {dayBreaksKm.map((km) => (
            <line
              key={km}
              x1={geo.x(km)}
              x2={geo.x(km)}
              y1={0}
              y2={H}
              stroke="var(--color-line-strong)"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={geo.line} fill="none" stroke="var(--color-ember)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {cur && (
            <line
              x1={geo.x(cur[0])}
              x2={geo.x(cur[0])}
              y1={0}
              y2={H}
              stroke="var(--color-snow)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {cur && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 bg-snow"
            style={{ left: `${(geo.x(cur[0]) / W) * 100}%`, top: `${(geo.y(cur[1]) / H) * 100}%` }}
          />
        )}
        {dayBreaksKm.length > 0 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1 text-[0.625rem] uppercase tracking-wider text-stone">
            {[0, ...dayBreaksKm].map((km, i) => (
              <span key={km} className="absolute pl-1.5" style={{ left: `${(geo.x(km) / W) * 100}%` }}>
                {t("day", { day: i + 1 })}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-stone">
        <span>0 km</span>
        <span>{fmtKm(geo.xMax / 2)} km</span>
        <span>{fmtKm(geo.xMax)} km</span>
      </div>
    </figure>
  );
}
