import type { GearCategory, GearItemAi, GearPerson } from "@/lib/ai/prompts/gear-list";
import type { GearWeather } from "@/lib/gear/weather";

export const experienceLevels = ["first_time", "some", "experienced"] as const;
export type Experience = (typeof experienceLevels)[number];

/** Route facts given to the model (only the route's own data). */
export type GearRouteInput = {
  slug: string;
  title: string;
  kind: "official" | "generated" | "curated";
  lengthKm: number;
  days: number;
  nights: number;
  ascentM: number | null;
  descentM: number | null;
  shape: string;
  difficulty: string | null;
  unmarkedConnectorKm: number;
  municipality: string | null;
  protectedAreas: { name: string; kind: string }[];
  shareNearWater: number | null;
  shareInProtectedArea: number | null;
  shareOffRoad: number | null;
  stages: {
    day: number;
    km: number;
    ascentM: number | null;
    from: { name: string | null; type: string } | null;
    to: { name: string | null; type: string } | null;
    overnight: string | null;
  }[];
  /** Official routes: overnight sites along the route with km from start. */
  overnightSitesAlong: { name: string | null; type: string; km: number }[];
  waterPointsKm: number[];
  campfireSitesKm: number[];
  toiletsAlong: number;
  startParking: boolean;
};

export type GearInputs = {
  route: GearRouteInput;
  startDate: string;
  weather: GearWeather;
  group: { adults: number; children: number; dog: boolean };
  experience: Experience;
};

/** Who carries how many (assigned on the server, lib/gear/generate.ts). */
export type GearCarrier = { person: string; quantity: number };
export type GearItem = GearItemAi & { id: string; carriers: GearCarrier[] };

export type GearResult = {
  categories: { id: GearCategory; omittedReason: string | null; items: GearItem[] }[];
  tips: string[];
  persons: GearPerson[];
  totals: {
    /** Carried weight (not worn, not optional), whole group, grams. */
    packG: number;
    wornG: number;
    byPerson: Record<string, number>;
  };
};

/** A stored or freshly made list as the pages show it. */
export type GearList = {
  inputs: GearInputs;
  result: GearResult;
  createdAt: string;
  provider: string;
  model: string;
  shareToken: string;
};

/**
 * A partner's product for one gear_items.item_key, shown under matching
 * list rows ("Kaupallinen yhteistyö"). Never given to the AI.
 */
export type PartnerProduct = {
  id: string;
  itemKey: string;
  partner: string;
  productName: string;
  priceEur: number | null;
  imageUrl: string | null;
};
