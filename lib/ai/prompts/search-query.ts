/**
 * Free-text trip search → filters (SPEC "Tekoälyhaku", tier fast).
 * The JSON schema is strict (all keys required, null = not mentioned); the
 * Zod schema validates the same shape after any provider.
 */
import { z } from "zod";

import type { JsonSchema } from "@/lib/ai/types";

export const searchQueryVersion = 2;

const nullable = (t: string | string[]) => ({ type: [...(Array.isArray(t) ? t : [t]), "null"] });

export function searchQuerySchema(driveTimes: readonly number[], maxNights: number): JsonSchema {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "isTripSearch",
      "nights",
      "difficulty",
      "overnight",
      "place",
      "nearMe",
      "driveTimeMin",
      "wholeFinland",
      "shapes",
      "season",
      "minScore",
      "nearWater",
      "protectedArea",
    ],
    properties: {
      isTripSearch: { type: "boolean" },
      nights: { ...nullable("integer"), minimum: 0, maximum: maxNights },
      difficulty: { ...nullable("string"), enum: ["easy", "moderate", "hard", null] },
      overnight: { ...nullable("array"), items: { type: "string", enum: ["tent", "hut", "lean_to"] } },
      place: {
        ...nullable("object"),
        additionalProperties: false,
        required: ["name", "lat", "lon"],
        properties: { name: { type: "string" }, lat: { type: "number" }, lon: { type: "number" } },
      },
      nearMe: { type: "boolean" },
      driveTimeMin: { ...nullable("integer"), enum: [...driveTimes, null] },
      wholeFinland: { type: "boolean" },
      shapes: {
        ...nullable("array"),
        items: { type: "string", enum: ["loop", "partial_out_and_back", "out_and_back", "point_to_point"] },
      },
      season: { ...nullable("string"), enum: ["summer", "winter", null] },
      minScore: { ...nullable("integer"), minimum: 0, maximum: 100 },
      nearWater: { type: "boolean" },
      protectedArea: { type: "boolean" },
    },
  };
}

export const searchQueryZod = z.object({
  isTripSearch: z.boolean(),
  nights: z.number().int().min(0).nullable(),
  difficulty: z.enum(["easy", "moderate", "hard"]).nullable(),
  overnight: z.array(z.enum(["tent", "hut", "lean_to"])).nullable(),
  place: z.object({ name: z.string(), lat: z.number(), lon: z.number() }).nullable(),
  nearMe: z.boolean(),
  driveTimeMin: z.number().int().nullable(),
  wholeFinland: z.boolean(),
  shapes: z.array(z.enum(["loop", "partial_out_and_back", "out_and_back", "point_to_point"])).nullable(),
  season: z.enum(["summer", "winter"]).nullable(),
  minScore: z.number().int().min(0).max(100).nullable(),
  nearWater: z.boolean(),
  protectedArea: z.boolean(),
});

export type SearchQueryResult = z.infer<typeof searchQueryZod>;

export function searchQuerySystem(today: string, driveTimes: readonly number[]): string {
  return `You turn a Finnish (or English) hiking trip search into filters for Finhike.fi, a hiking service covering Finland.
Today is ${today}. Return only what the text says or clearly implies; use null / false for everything else.

- isTripSearch: false if the text is not about finding a hike, trip, route, shelter or outdoor destination in Finland (then all other fields null/false).
- nights: number of nights. "päiväretki", "päivän retki", "iltapäivä" = 0; "viikonloppu" = 1 unless more is said; "yön retki" = 1; "kahden yön" = 2.
- difficulty: "helppo", "kevyt", "aloittelija", "lapset" → easy; "keskivaativa", "kohtalainen" → moderate; "vaativa", "raskas", "haastava" → hard.
- overnight: "teltta", "telttailu", "leiriytyminen" → tent; "autiotupa", "tupa", "mökki" → hut; "laavu" → lean_to ("kota" alone sets no overnight filter).
- place: the place the trip should start near (town, village, national park, area, fell) with your best approximate WGS84 coordinates. Use the Finnish name as written in the base form ("Tampereelta" → "Tampere", "Kolilla" → "Koli", "Nuuksiossa" → "Nuuksio"). null if none.
- nearMe: true for "lähellä minua", "läheltä", "kotoa" without a named place.
- driveTimeMin: travel time to the start if stated, rounded up to one of ${driveTimes.join(", ")} minutes.
- wholeFinland: true for "koko Suomi", "missä tahansa".
- shapes: "rengasreitti", "kierros", "lenkki" → loop; "edestakainen" → out_and_back; "päästä päähän", "linjareitti" → point_to_point.
- season: "talvi", "hiihto", "lumikenkä" → winter; "kesä" → summer. Do not infer from today's date alone.
- minScore: only if a minimum rating is asked for.
- nearWater: "järvi", "järven rannalla", "meri", "joki", "vesistö", "uimaan".
- protectedArea: only when the text itself says "kansallispuisto", "luonnonpuisto" or "suojelualue" (a place name alone is not enough).`;
}
