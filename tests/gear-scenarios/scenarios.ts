/**
 * Gear list test scenarios (SPEC "Varustelista", Testisarja). Each scenario
 * is a synthetic route, weather and group; `expect` lists the item keys that
 * must be in the list as essential or recommended (an inner array = any one
 * of them). Common checks for every scenario are in run.ts.
 */
import { typicalWeather, type WeatherRegion } from "../../config/typical-weather";
import type { GearItemKey } from "../../lib/ai/prompts/gear-list";
import type { Experience, GearInputs, GearRouteInput } from "../../lib/gear/types";
import type { ForecastDay } from "../../lib/gear/weather";

export type Scenario = {
  id: string;
  description: string;
  inputs: GearInputs;
  expect: (GearItemKey | GearItemKey[])[];
};

type Overnight = "hut" | "lean_to" | "camp_site" | "wild_camp";
const siteType: Record<Overnight, string> = { hut: "wilderness_hut", lean_to: "lean_to", camp_site: "camp_site", wild_camp: "wild_camp" };

function route(o: {
  title: string;
  nights: number;
  kmPerDay: number;
  overnight?: Overnight | Overnight[];
  reservable?: boolean;
  protectedArea?: string;
  municipality: string;
  waterPoints?: number;
  nearWater?: number;
}): GearRouteInput {
  const days = o.nights + 1;
  const each: Overnight = Array.isArray(o.overnight) ? "lean_to" : (o.overnight ?? "lean_to");
  const overnights: Overnight[] = Array.isArray(o.overnight) ? o.overnight : Array.from({ length: o.nights }, () => each);
  const stages = Array.from({ length: days }, (_, i) => {
    const night = i < o.nights ? overnights[i] : null;
    const type = night ? (night === "hut" && o.reservable ? "reservable_hut" : siteType[night]) : null;
    return {
      day: i + 1,
      km: o.kmPerDay,
      ascentM: Math.round(o.kmPerDay * 12),
      from: i === 0 ? { name: "Pysäköintialue", type: "parking" } : { name: `Yöpaikka ${i}`, type: siteType[overnights[i - 1]] },
      to: night && type ? { name: `Yöpaikka ${i + 1}`, type } : { name: "Pysäköintialue", type: "parking" },
      overnight: night,
    };
  });
  const lengthKm = o.kmPerDay * days;
  return {
    slug: `test-${o.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title: o.title,
    kind: "generated",
    lengthKm,
    days,
    nights: o.nights,
    ascentM: Math.round(lengthKm * 12),
    descentM: Math.round(lengthKm * 12),
    shape: "loop",
    difficulty: o.kmPerDay > 18 ? "hard" : o.kmPerDay > 12 ? "moderate" : "easy",
    unmarkedConnectorKm: 0.4,
    municipality: o.municipality,
    protectedAreas: o.protectedArea ? [{ name: o.protectedArea, kind: "national_park" }] : [],
    shareNearWater: o.nearWater ?? 0.4,
    shareInProtectedArea: o.protectedArea ? 0.7 : 0,
    shareOffRoad: 0.9,
    stages,
    overnightSitesAlong: [],
    waterPointsKm: Array.from({ length: o.waterPoints ?? 2 }, (_, i) => Math.round(((i + 1) * lengthKm) / ((o.waterPoints ?? 2) + 1))),
    campfireSitesKm: [3, Math.round(lengthKm / 2)],
    toiletsAlong: 2,
    startParking: true,
  };
}

function weather(region: WeatherRegion, month: number, forecast: ForecastDay[] | null = null): GearInputs["weather"] {
  return { region, month, typical: typicalWeather(region, month), forecast, forecastFailed: false };
}

function inputs(
  r: GearRouteInput,
  startDate: string,
  w: GearInputs["weather"],
  group: Partial<GearInputs["group"]> = {},
  experience: Experience = "some",
): GearInputs {
  return { route: r, startDate, weather: w, group: { adults: 2, children: 0, dog: false, ...group }, experience };
}

const forecastDays = (start: string, rows: [number, number, number, number][]): ForecastDay[] =>
  rows.map(([minC, maxC, precipMm, windMaxMs], i) => ({
    date: new Date(Date.parse(`${start}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    minC,
    maxC,
    precipMm,
    windMaxMs,
  }));

const bugs: GearItemKey[] = ["insect_repellent", "mosquito_net"];
const winterTravel: GearItemKey[] = ["skis", "snowshoes"];

export const scenarios: Scenario[] = [
  {
    id: "nov-2n-leanto-first",
    description: "marraskuu, 2 yötä, laavu, ensikertalainen",
    inputs: inputs(route({ title: "Seitsemisen laavukierros", nights: 2, kmPerDay: 12, municipality: "Ikaalinen", protectedArea: "Seitsemisen kansallispuisto" }), "2026-11-13", weather("south", 11), {}, "first_time"),
    expect: ["headlamp", "water_treatment", "sleeping_bag", "sleeping_pad", "insulated_jacket", "rain_jacket", "stove", "fire_starter", "compass", "power_bank"],
  },
  {
    id: "jul-family-daytrip",
    description: "heinäkuu, perhe, 2 lasta, päiväretki",
    inputs: inputs(route({ title: "Nuuksion päiväpolku", nights: 0, kmPerDay: 7, municipality: "Espoo", protectedArea: "Nuuksion kansallispuisto" }), "2027-07-10", weather("south", 7), { children: 2 }),
    expect: ["water_bottle", bugs, "sunscreen", "tick_remover", "rain_jacket", "child_snacks"],
  },
  {
    id: "mar-lapland-hut-ski",
    description: "maaliskuu, Lappi, autiotupa, hiihto",
    inputs: inputs(route({ title: "Urho Kekkosen kansallispuiston hiihtovaellus", nights: 2, kmPerDay: 15, overnight: "hut", municipality: "Inari", protectedArea: "Urho Kekkosen kansallispuisto", waterPoints: 0 }), "2027-03-12", weather("lapland", 3), {}, "experienced"),
    expect: ["snow_shovel", winterTravel, "headlamp", "sleeping_bag", "sleeping_pad", "insulated_jacket", "stove", "fuel", "compass", "sunglasses"],
  },
  {
    id: "aug-central-wildcamp",
    description: "elokuu, Keski-Suomi, vapaa telttailu 1 yö",
    inputs: inputs(route({ title: "Keuruun harjureitti", nights: 1, kmPerDay: 14, overnight: "wild_camp", municipality: "Keuruu" }), "2027-08-14", weather("central", 8)),
    expect: ["tent", "sleeping_bag", "sleeping_pad", "water_treatment", "headlamp", "stove", bugs, "trash_bag", "tick_remover"],
  },
  {
    id: "jun-lapland-fell-3n",
    description: "kesäkuu, Lappi, tunturi, 3 yötä autiotupia",
    inputs: inputs(route({ title: "Pallas–Hetta", nights: 3, kmPerDay: 14, overnight: "hut", municipality: "Enontekiö", protectedArea: "Pallas-Yllästunturin kansallispuisto" }), "2027-06-21", weather("lapland", 6), {}, "experienced"),
    expect: [bugs, "water_treatment", "compass", "sunscreen", "rain_jacket", "power_bank", "stove"],
  },
  {
    id: "dec-south-daytrip-first",
    description: "joulukuu, Etelä-Suomi, päiväretki yksin, ensikertalainen",
    inputs: inputs(route({ title: "Sipoonkorven talvipolku", nights: 0, kmPerDay: 10, municipality: "Vantaa", protectedArea: "Sipoonkorven kansallispuisto" }), "2026-12-19", weather("south", 12), { adults: 1 }, "first_time"),
    expect: ["headlamp", "insulated_jacket", "warm_hat", "gloves", "power_bank"],
  },
  {
    id: "jan-central-kota-dog",
    description: "tammikuu, Keski-Suomi, kota 1 yö, koira",
    inputs: inputs(route({ title: "Leivonmäen kotaretki", nights: 1, kmPerDay: 9, overnight: "lean_to", municipality: "Joutsa", protectedArea: "Leivonmäen kansallispuisto" }), "2027-01-16", weather("central", 1), { dog: true }),
    expect: ["dog_food", "dog_leash", ["dog_sleeping_pad", "dog_jacket"], "sleeping_bag", "sleeping_pad", "headlamp", "stove", "fire_starter", "insulated_jacket", "thermos"],
  },
  {
    id: "sep-lapland-ruska",
    description: "syyskuu, Lappi, ruska, 2 yötä tupa ja teltta",
    inputs: inputs(route({ title: "Kiilopään ruskavaellus", nights: 2, kmPerDay: 13, overnight: ["hut", "wild_camp"], municipality: "Inari" }), "2027-09-10", weather("lapland", 9)),
    expect: ["headlamp", "rain_jacket", "water_treatment", "tent", "compass", "fire_starter", "insulated_jacket"],
  },
  {
    id: "may-south-leanto-ticks",
    description: "toukokuu, Etelä-Suomi, 1 yö laavu, ensikertalainen",
    inputs: inputs(route({ title: "Kurjenrahkan laavuretki", nights: 1, kmPerDay: 10, municipality: "Turku", protectedArea: "Kurjenrahkan kansallispuisto" }), "2027-05-22", weather("south", 5), {}, "first_time"),
    expect: ["tick_remover", bugs, "headlamp", "sleeping_bag", "sleeping_pad", "water_treatment", "stove"],
  },
  {
    id: "oct-north-reservable-4",
    description: "lokakuu, Pohjois-Suomi, 2 yötä varaustupa, 4 aikuista",
    inputs: inputs(route({ title: "Syötteen tupaketju", nights: 2, kmPerDay: 15, overnight: "hut", reservable: true, municipality: "Pudasjärvi", protectedArea: "Syötteen kansallispuisto" }), "2027-10-08", weather("north", 10), { adults: 4 }),
    expect: ["headlamp", "rain_jacket", "compass", "power_bank", "sleeping_bag", "water_treatment"],
  },
  {
    id: "feb-lapland-snowshoe-leanto",
    description: "helmikuu, Lappi, lumikenkäily, 1 yö laavu",
    inputs: inputs(route({ title: "Pyhän lumikenkäreitti", nights: 1, kmPerDay: 8, overnight: "lean_to", municipality: "Pelkosenniemi", protectedArea: "Pyhä-Luoston kansallispuisto" }), "2027-02-20", weather("lapland", 2), {}, "experienced"),
    expect: ["snow_shovel", winterTravel, "sleeping_bag", "sleeping_pad", "insulated_jacket", "headlamp", "stove", "fuel", "thermos"],
  },
  {
    id: "jul-family-campsite-3kids",
    description: "heinäkuu, perhe, 3 lasta, 1 yö leirintäalue",
    inputs: inputs(route({ title: "Repoveden perheretki", nights: 1, kmPerDay: 6, overnight: "camp_site", municipality: "Kouvola", protectedArea: "Repoveden kansallispuisto" }), "2027-07-17", weather("south", 7), { children: 3 }, "first_time"),
    expect: ["tent", "sleeping_bag", "sleeping_pad", bugs, "sunscreen", "tick_remover", "water_treatment"],
  },
  {
    id: "aug-central-dog-daytrip",
    description: "elokuu, Keski-Suomi, päiväretki koiran kanssa",
    inputs: inputs(route({ title: "Pyhä-Häkin päiväkierros", nights: 0, kmPerDay: 9, municipality: "Saarijärvi", protectedArea: "Pyhä-Häkin kansallispuisto" }), "2027-08-07", weather("central", 8), { adults: 1, dog: true }),
    expect: ["dog_leash", "dog_bowl", "dog_poop_bags", "water_bottle", bugs, "tick_remover"],
  },
  {
    id: "apr-lapland-spring-ski",
    description: "huhtikuu, Lappi, kevättalven hiihto, 2 yötä tupa",
    inputs: inputs(route({ title: "Saariselän kevätlatu", nights: 2, kmPerDay: 18, overnight: "hut", municipality: "Inari", protectedArea: "Urho Kekkosen kansallispuisto" }), "2027-04-10", weather("lapland", 4), {}, "experienced"),
    expect: ["snow_shovel", winterTravel, "sunglasses", "sunscreen", "sleeping_bag", "headlamp", "stove"],
  },
  {
    id: "nov-lapland-polar-dusk",
    description: "marraskuu, Lappi, lyhyt päivä, 1 yö autiotupa",
    inputs: inputs(route({ title: "Luoston marraskuun tuparetki", nights: 1, kmPerDay: 10, overnight: "hut", municipality: "Sodankylä" }), "2026-11-27", weather("lapland", 11), {}, "experienced"),
    expect: ["headlamp", ["spare_batteries", "power_bank"], "insulated_jacket", "sleeping_bag", "compass", "stove"],
  },
  {
    id: "jun-south-dry-route",
    description: "kesäkuu, Etelä-Suomi, 2 yötä, ei vesipisteitä",
    inputs: inputs(route({ title: "Harjureitti ilman vesipisteitä", nights: 2, kmPerDay: 16, overnight: "lean_to", municipality: "Hämeenlinna", waterPoints: 0, nearWater: 0.05 }), "2027-06-12", weather("south", 6)),
    expect: [["water_container", "water_bottle"], "water_treatment", "sleeping_bag", bugs, "tick_remover", "sunscreen"],
  },
  {
    id: "sep-south-storm-forecast",
    description: "syyskuu, Etelä-Suomi, ennusteessa sadetta ja tuulta",
    inputs: inputs(
      route({ title: "Liesjärven sadeviikonloppu", nights: 1, kmPerDay: 12, overnight: "lean_to", municipality: "Tammela", protectedArea: "Liesjärven kansallispuisto" }),
      "2026-12-12",
      weather("south", 9, forecastDays("2026-12-12", [[6, 12, 18, 14], [5, 10, 9, 11]])),
    ),
    expect: ["rain_jacket", "rain_pants", "sleeping_bag", ["spare_clothes", "base_layer"], "headlamp"],
  },
  {
    id: "jan-lapland-deep-cold",
    description: "tammikuu, Lappi, ennusteessa −25 °C, 1 yö",
    inputs: inputs(
      route({ title: "Pakkasretki Kaunispäälle", nights: 1, kmPerDay: 8, overnight: "hut", municipality: "Inari" }),
      "2026-12-14",
      weather("lapland", 1, forecastDays("2026-12-14", [[-27, -19, 0.4, 3], [-25, -18, 0.2, 2]])),
      {},
      "experienced",
    ),
    expect: ["insulated_jacket", "sleeping_bag", "sleeping_pad", "thermos", "stove", "fuel", "snow_shovel", "headlamp", ["hand_warmers", "gloves"]],
  },
  {
    id: "jul-central-solo-3n-first",
    description: "heinäkuu, Keski-Suomi, yksin 3 yötä laavuilla, ensikertalainen",
    inputs: inputs(route({ title: "Isojärven laavuvaellus", nights: 3, kmPerDay: 13, overnight: "lean_to", municipality: "Kuhmoinen", protectedArea: "Isojärven kansallispuisto" }), "2027-07-03", weather("central", 7), { adults: 1 }, "first_time"),
    expect: ["water_treatment", "sleeping_bag", "sleeping_pad", bugs, "power_bank", "compass", "stove", "tick_remover"],
  },
  {
    id: "oct-central-family-dog",
    description: "lokakuu, Keski-Suomi, aikuiset, lapsi ja koira, kota",
    inputs: inputs(route({ title: "Etelä-Konneveden kotaretki", nights: 1, kmPerDay: 8, overnight: "lean_to", municipality: "Konnevesi", protectedArea: "Etelä-Konneveden kansallispuisto" }), "2027-10-16", weather("central", 10), { children: 1, dog: true }),
    expect: ["headlamp", "sleeping_bag", "sleeping_pad", "dog_food", "dog_leash", "rain_jacket", "stove", "child_snacks"],
  },
];
