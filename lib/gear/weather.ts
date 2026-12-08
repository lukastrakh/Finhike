import "server-only";

import { cacheLife } from "next/cache";

import type { AppConfig } from "@/config/app-config";
import { typicalWeather, type TypicalWeather, type WeatherRegion } from "@/config/typical-weather";

/**
 * Weather for the gear list (SPEC "Varustelista"): the FMI forecast for the
 * route centre when the trip starts within gearList.forecastDays, and always
 * the typical weather of the month and region (day length, snow, context).
 */

const FMI_WFS = "https://opendata.fmi.fi/wfs";
const STORED_QUERY = "fmi::forecast::edited::weather::scandinavia::point::simple";
const PARAMETERS = ["Temperature", "Precipitation1h", "WindSpeedMS"] as const;
const TIME_ZONE = "Europe/Helsinki";
const DAY_MS = 86_400_000;

export type ForecastDay = { date: string; minC: number; maxC: number; precipMm: number; windMaxMs: number };

export type GearWeather = {
  region: WeatherRegion;
  month: number;
  typical: TypicalWeather;
  /** Days of the trip covered by the forecast; null beyond the forecast range or if FMI failed. */
  forecast: ForecastDay[] | null;
  forecastFailed: boolean;
};

const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's date in Finland, YYYY-MM-DD. */
export function todayInFinland(now = new Date()): string {
  return localDate.format(now);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);
}

/**
 * Typical-weather region of a route centre: latitude bands, plus the east
 * (Savo, North Karelia, south Kainuu, e.g. Koli, Kuopio, Joensuu) whose
 * continental climate follows Joensuu rather than Jyväskylä or coastal Oulu.
 */
export function weatherRegion(lat: number, lon: number, config: AppConfig): WeatherRegion {
  const r = config.gearList.regionMinLat;
  const e = config.gearList.regionEast;
  if (lat >= r.lapland) return "lapland";
  if (lon >= e.minLon && lat >= e.minLat && lat < e.maxLat) return "east";
  if (lat >= r.north) return "north";
  if (lat >= r.central) return "central";
  return "south";
}

/** FMI forecast for a point, summarised per Finnish calendar day. Cached for an hour; throws on failure. */
async function fetchForecast(lat: number, lon: number, from: string, to: string, stepHours: number): Promise<ForecastDay[]> {
  "use cache";
  cacheLife("hours");
  const url = new URL(FMI_WFS);
  url.search = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "getFeature",
    storedquery_id: STORED_QUERY,
    latlon: `${lat},${lon}`,
    parameters: PARAMETERS.join(","),
    timestep: String(stepHours * 60),
    // A day of margin each side: days are bucketed in Finnish time below.
    starttime: `${addDays(from, -1)}T00:00:00Z`,
    endtime: `${addDays(to, 1)}T00:00:00Z`,
  }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`FMI ${res.status}`);
  const xml = await res.text();
  const re =
    /<BsWfs:Time>([^<]+)<\/BsWfs:Time>\s*<BsWfs:ParameterName>([^<]+)<\/BsWfs:ParameterName>\s*<BsWfs:ParameterValue>([^<]*)<\/BsWfs:ParameterValue>/g;
  const days = new Map<string, { t: number[]; p: number[]; w: number[] }>();
  for (const [, time, param, raw] of xml.matchAll(re)) {
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value)) continue;
    const date = localDate.format(new Date(time));
    if (date < from || date > to) continue;
    const d = days.get(date) ?? { t: [], p: [], w: [] };
    if (param === "Temperature") d.t.push(value);
    else if (param === "Precipitation1h") d.p.push(value);
    else if (param === "WindSpeedMS") d.w.push(value);
    days.set(date, d);
  }
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return [...days.entries()]
    .filter(([, d]) => d.t.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({
      date,
      minC: round1(Math.min(...d.t)),
      maxC: round1(Math.max(...d.t)),
      // Hourly amounts sampled every stepHours: scale up to a daily estimate.
      precipMm: round1(d.p.reduce((a, b) => a + b, 0) * stepHours),
      windMaxMs: round1(d.w.length ? Math.max(...d.w) : 0),
    }));
}

export async function gearWeather(
  centre: { lat: number; lon: number },
  startDate: string,
  days: number,
  config: AppConfig,
): Promise<GearWeather> {
  const region = weatherRegion(centre.lat, centre.lon, config);
  const month = Number(startDate.slice(5, 7));
  const base = { region, month, typical: typicalWeather(region, month) };
  const ahead = daysBetween(todayInFinland(), startDate);
  if (ahead < 0 || ahead >= config.gearList.forecastDays) return { ...base, forecast: null, forecastFailed: false };
  const lat = Math.round(centre.lat * 100) / 100;
  const lon = Math.round(centre.lon * 100) / 100;
  try {
    const forecast = await fetchForecast(lat, lon, startDate, addDays(startDate, days - 1), config.gearList.forecastStepHours);
    return { ...base, forecast: forecast.length ? forecast : null, forecastFailed: forecast.length === 0 };
  } catch (err) {
    console.error("FMI forecast failed:", err instanceof Error ? err.message : err);
    return { ...base, forecast: null, forecastFailed: true };
  }
}
