/**
 * Typical weather by month and region for gear lists when the trip starts
 * beyond the forecast range (SPEC "Varustelista": kuukausi × alue).
 *
 * Computed 9.12.2026 from FMI daily observations 1991–2020 (open data,
 * stored query fmi::observations::weather::daily::simple) at one reference
 * station per region: Helsinki-Vantaa 100968 (south), Jyväskylä airport
 * 137208 (central = west and central Finland), Joensuu airport 101608
 * (east, added 8.12.2026), Oulu airport 101786 (north) and Sodankylä
 * Tähtelä 101932 (Lapland). Regions are picked by the route centre
 * (lib/gear/weather.ts weatherRegion).
 * - maxC / minC: mean daily maximum / minimum temperature.
 * - precipMm: mean monthly precipitation over months with complete data
 *   (Jyväskylä 23, Oulu 9–10 and Joensuu 9 such years, the others 30).
 * - snow: share of days with snow depth ≥ 1 cm; "usual" ≥ 50 %,
 *   "possible" ≥ 10 %, else "none".
 * - daylightH: astronomical day length on the 15th at the station.
 * Rounded to 0.1; meant for gear advice, not as official climate normals.
 */
export const weatherRegions = ["south", "central", "east", "north", "lapland"] as const;
export type WeatherRegion = (typeof weatherRegions)[number];

export type TypicalWeather = {
  maxC: number;
  minC: number;
  precipMm: number;
  snow: "none" | "possible" | "usual";
  daylightH: number;
};

type Row = [maxC: number, minC: number, precipMm: number, snow: TypicalWeather["snow"], daylightH: number];

// Index 0 = January.
const table: Record<WeatherRegion, Row[]> = {
  south: [
    [-1.8, -7.1, 54, "usual", 6.6],
    [-2, -7.9, 41, "usual", 9],
    [2.2, -5, 34, "usual", 11.6],
    [9.1, 0.1, 36, "possible", 14.5],
    [16, 5.3, 39, "none", 17.2],
    [20.1, 10.2, 64, "none", 18.9],
    [23, 13.3, 64, "none", 18.2],
    [21.2, 12, 78, "none", 15.7],
    [15.7, 7.7, 61, "none", 12.7],
    [8.6, 2.8, 79, "none", 9.9],
    [3.4, -1, 70, "possible", 7.3],
    [0.4, -4.4, 62, "usual", 5.8],
  ],
  central: [
    [-4.7, -11.1, 45, "usual", 6],
    [-3.8, -11.2, 34, "usual", 8.7],
    [0.8, -8.5, 30, "usual", 11.5],
    [7.9, -2.2, 31, "usual", 14.7],
    [15.2, 3.1, 44, "none", 17.8],
    [19.5, 8.2, 69, "none", 19.9],
    [22.2, 11.4, 83, "none", 18.9],
    [19.9, 9.5, 64, "none", 16],
    [14.4, 5.3, 55, "none", 12.8],
    [6.8, 0.9, 65, "none", 9.7],
    [1.6, -2.7, 53, "possible", 6.8],
    [-1.9, -7.2, 54, "usual", 5],
  ],
  north: [
    [-4.9, -11.9, 29, "usual", 5],
    [-4.7, -12, 25, "usual", 8.3],
    [-0.4, -8.4, 27, "usual", 11.5],
    [5.8, -2.5, 22, "usual", 15.1],
    [12.7, 3.4, 29, "none", 18.6],
    [17.9, 9.3, 46, "none", 21.8],
    [21.1, 12.5, 59, "none", 20.2],
    [18.9, 10.6, 56, "none", 16.5],
    [13.2, 6, 41, "none", 12.9],
    [5.8, 0.6, 46, "possible", 9.5],
    [0.5, -4.2, 42, "usual", 6],
    [-2.7, -8.8, 34, "usual", 3.7],
  ],
  east: [
    [-5.6, -12, 51, "usual", 5.9],
    [-5.4, -12.2, 39, "usual", 8.7],
    [-0.1, -8.1, 40, "usual", 11.5],
    [6.3, -2.3, 37, "usual", 14.8],
    [14.1, 3.6, 42, "possible", 17.8],
    [19, 9.3, 72, "none", 20],
    [21.9, 12.5, 72, "none", 19],
    [19.4, 10.8, 67, "none", 16.1],
    [13.4, 6.3, 65, "none", 12.8],
    [6, 1, 68, "possible", 9.7],
    [0.4, -3.9, 59, "usual", 6.7],
    [-3.1, -8.4, 55, "usual", 4.9],
  ],
  lapland: [
    [-8.1, -17.5, 36, "usual", 3.6],
    [-7.6, -17.2, 31, "usual", 7.8],
    [-1.8, -12.9, 30, "usual", 11.4],
    [4, -6, 32, "usual", 15.4],
    [10.5, 0.7, 40, "possible", 19.8],
    [16.9, 6.9, 61, "none", 24],
    [20.2, 10.1, 76, "none", 22.7],
    [17.4, 7.8, 56, "none", 17.2],
    [11.1, 3.3, 52, "none", 13],
    [2.9, -2.8, 47, "possible", 9.1],
    [-2.8, -9.2, 42, "usual", 5],
    [-5.7, -14, 41, "usual", 0.9],
  ],
};

/** month: 1–12. */
export function typicalWeather(region: WeatherRegion, month: number): TypicalWeather {
  const [maxC, minC, precipMm, snow, daylightH] = table[region][month - 1];
  return { maxC, minC, precipMm, snow, daylightH };
}
