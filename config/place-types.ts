/**
 * Source type → own category mapping for the import (SPEC.md, "Datalähteet,
 * tuonti ja päivitys", step 1). Lipas renewed its type classification in
 * January 2025, so codes live here instead of in import code.
 *
 * The import (scripts/import, Python) reads this through
 * scripts/import/print-config.ts, so keep everything JSON-serialisable.
 */

export const placeCategories = [
  "lean_to",
  "kota",
  "wilderness_hut",
  "reservable_hut",
  "campfire",
  "camp_site",
  "viewpoint",
  "parking",
  "toilet",
  "water",
] as const;
export type PlaceCategory = (typeof placeCategories)[number];

/** Categories that can be a night stop of a generated route. */
export const overnightCategories: PlaceCategory[] = [
  "lean_to",
  "kota",
  "wilderness_hut",
  "reservable_hut",
  "camp_site",
];

/**
 * Places in the same group closer than import.duplicateMergeDistanceM are
 * one place (Lipas wins). Groups absorb categorisation differences between
 * sources (a "kota" in Lipas may be a lean_to in OSM).
 */
export const duplicateGroups: Record<PlaceCategory, string> = {
  lean_to: "shelter",
  kota: "shelter",
  wilderness_hut: "hut",
  reservable_hut: "hut",
  campfire: "campfire",
  camp_site: "camp_site",
  viewpoint: "viewpoint",
  parking: "parking",
  toilet: "toilet",
  water: "water",
};

/**
 * Categories imported only near the routing network or an overnight place
 * (import.serviceMaxDistanceM): there are tens of thousands of urban ones.
 */
export const nearRouteOnlyCategories: PlaceCategory[] = ["parking", "toilet", "water"];

/**
 * Text rules applied in order to the lower-cased name + description; the
 * first match overrides the category and/or adds attributes.
 */
type TextRule = {
  pattern: string;
  category?: PlaceCategory;
  attributes?: Record<string, string | number | boolean>;
};

const shelterRules: TextRule[] = [{ pattern: "\\bkota\\b|kota$|kodan\\b|kammi", category: "kota" }];
const dayHutPattern = "päivätupa|taukotupa";
const hutRules: TextRule[] = [
  { pattern: "varaus|varattava|vuokra", category: "reservable_hut" },
  { pattern: dayHutPattern, attributes: { day_use: true } },
];
/** Lipas 301 (laavu/kota/kammi) and 302 (tupa) mix types: a kota stays a kota and a taukotupa is a day hut in both. */
const lipasShelterRules: TextRule[] = [
  ...shelterRules,
  { pattern: dayHutPattern, category: "wilderness_hut", attributes: { day_use: true } },
];
const lipasHutRules: TextRule[] = [...shelterRules, ...hutRules];

export type LipasPlaceType = {
  typeCode: number;
  layer: string;
  category: PlaceCategory;
  rules?: TextRule[];
};

/** Not imported: 304 ulkoilumaja/hiihtomaja (day-use buildings), 207 opastuspiste. */
export const lipasPlaceTypes: LipasPlaceType[] = [
  { typeCode: 301, layer: "lipas_301_laavu_kota_kammi", category: "lean_to", rules: lipasShelterRules },
  { typeCode: 302, layer: "lipas_302_tupa", category: "wilderness_hut", rules: lipasHutRules },
  { typeCode: 202, layer: "lipas_202_telttailu_ja_leiriytyminen", category: "camp_site" },
  { typeCode: 206, layer: "lipas_206_ruoanlaittopaikka", category: "campfire" },
  { typeCode: 204, layer: "lipas_204_luontotorni", category: "viewpoint" },
];

/** Marked route types: official_routes and the routing graph (SPEC step 5). */
export const lipasRouteTypes = [
  { typeCode: 4405, layer: "lipas_4405_retkeilyreitti", routeType: "hiking_trail" },
  { typeCode: 4404, layer: "lipas_4404_luontopolku", routeType: "nature_trail" },
  { typeCode: 4406, layer: "lipas_4406_monikayttoreitti", routeType: "multi_use_trail" },
  { typeCode: 4403, layer: "lipas_4403_kavelyreitti", routeType: "walking_route" },
];

export type OsmPlaceRule = {
  /** All must match; an array means "any of". */
  tags: Record<string, string | string[]>;
  category: PlaceCategory;
  rules?: TextRule[];
};

/** First matching rule wins. Objects with access=private|no are skipped. */
export const osmPlaceRules: OsmPlaceRule[] = [
  { tags: { tourism: "wilderness_hut", reservation: "required" }, category: "reservable_hut" },
  { tags: { tourism: "wilderness_hut" }, category: "wilderness_hut", rules: hutRules },
  { tags: { amenity: "shelter", shelter_type: "basic_hut" }, category: "wilderness_hut", rules: [...shelterRules, ...hutRules] },
  { tags: { amenity: "shelter", shelter_type: ["lean_to", "weather_shelter"] }, category: "lean_to", rules: shelterRules },
  { tags: { tourism: "camp_site" }, category: "camp_site" },
  { tags: { leisure: "firepit" }, category: "campfire" },
  { tags: { tourism: "viewpoint" }, category: "viewpoint" },
  { tags: { amenity: "parking" }, category: "parking" },
  { tags: { amenity: "toilets" }, category: "toilet" },
  { tags: { amenity: "drinking_water" }, category: "water" },
];

/** OSM tags copied into places.attributes when present. */
export const osmAttributeTags = [
  "shelter_type",
  "fireplace",
  "firewood",
  "capacity",
  "beds",
  "reservation",
  "wheelchair",
  "fee",
  "website",
  "operator",
  "drinking_water",
  "toilets",
];

/**
 * OSM highway values that count as roads for the tranquility subscore (share
 * on roads, road crossings). Forest tracks, paths and service roads
 * (driveways, parking aisles) are not roads here.
 */
export const osmRoadHighways = [
  "motorway",
  "motorway_link",
  "trunk",
  "trunk_link",
  "primary",
  "primary_link",
  "secondary",
  "secondary_link",
  "tertiary",
  "tertiary_link",
  "unclassified",
  "residential",
  "living_street",
];

/** SYKE protection area type abbreviation → kind (others: nature_reserve). */
export const protectedAreaKinds: Record<string, "national_park" | "strict_reserve"> = {
  KPU: "national_park",
  KPM: "national_park",
  LPU: "strict_reserve",
};

export const sykeProtectedAreaLayers = [
  "PS.ProtectedSitesValtionOmistamaLuonnonsuojelualue",
  "PS.ProtectedSitesYksityistenMaillaOlevaLuonnonsuojelualue",
];
