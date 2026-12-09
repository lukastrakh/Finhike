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
  "day_shelter",
  "campfire",
  "camp_site",
  "viewpoint",
  "parking",
  "toilet",
  "water",
] as const;
export type PlaceCategory = (typeof placeCategories)[number];

/**
 * Categories that can be a night stop of a generated route. day_shelter
 * (taukotupa, päivätupa, weather shelters) is a rest place, never one of these.
 */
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
  day_shelter: "shelter",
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
  /** Match the pattern against the name only (default: name + description). */
  nameOnly?: boolean;
  /** The rule does not apply when name + description match this (e.g. an overnight word). */
  unless?: string;
  category?: PlaceCategory;
  attributes?: Record<string, string | number | boolean>;
};

/**
 * Names of places that are not overnight places although the source files them
 * under laavu/tupa/camp site (V30: "Parkin Grilli", "Kiviniemen retkisauna").
 * Matched against the name only and skipped when the name or description has an
 * overnight word, so "Saunalahden laavu" stays a laavu. Migration
 * 20261216000001_overnight_names.sql applies the same patterns to existing rows.
 */
const overnightWordsPattern =
  "laavu|tupa|kämppä|mökki|(^|[^a-zäö])maja([^a-zäö]|$)|pirtti|(^|[^a-zäö])kota([^a-zäö]|$)|kammi|varaus|vuokra|yöpy|majoit|autio|camping|leirintä|telttail|teltta|leiri";
/** Cooking and grill places. */
export const campfireNamePattern = "grilli|keittokatos|nuotiopaikka|tulipaikka";
/** Saunas, weather shelters, swimming spots, cafés, toilets and other day facilities. */
export const dayFacilityNamePattern =
  "sauna(?![a-zäö])|sääsuoja|uimaranta|uimapaikka|käymälä|kahvila|kahvio|ravintola|kioski|pukukoppi|varasto|opastus|infotaulu|bussikatos|odotuskatos|pysäkki";
const nonOvernightNameRules: TextRule[] = [
  { pattern: campfireNamePattern, nameOnly: true, unless: overnightWordsPattern, category: "campfire" },
  { pattern: dayFacilityNamePattern, nameOnly: true, unless: overnightWordsPattern, category: "day_shelter" },
];

const kotaRule: TextRule = { pattern: "\\bkota\\b|kota$|kodan\\b|kammi", category: "kota" };
/** Taukotupa and päivätupa are day-use rest places: nobody plans a night there. */
const dayHutRule: TextRule = { pattern: "päivätupa|taukotupa", category: "day_shelter", attributes: { day_use: true } };
/** Lipas 301 (laavu/kota/kammi) and 302 (tupa) mix types: a kota stays a kota and a taukotupa is a day shelter in both. */
const shelterRules: TextRule[] = [...nonOvernightNameRules, kotaRule, dayHutRule];
const hutRules: TextRule[] = [...nonOvernightNameRules, { pattern: "varaus|varattava|vuokra", category: "reservable_hut" }, dayHutRule];
const lipasHutRules: TextRule[] = [kotaRule, ...hutRules];

export type LipasPlaceType = {
  typeCode: number;
  layer: string;
  category: PlaceCategory;
  rules?: TextRule[];
};

/** Not imported: 304 ulkoilumaja/hiihtomaja (day-use buildings), 207 opastuspiste. */
export const lipasPlaceTypes: LipasPlaceType[] = [
  { typeCode: 301, layer: "lipas_301_laavu_kota_kammi", category: "lean_to", rules: shelterRules },
  { typeCode: 302, layer: "lipas_302_tupa", category: "wilderness_hut", rules: lipasHutRules },
  { typeCode: 202, layer: "lipas_202_telttailu_ja_leiriytyminen", category: "camp_site", rules: nonOvernightNameRules },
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

/** OSM shelter_type values that are rest places only. */
const nonOvernightShelterTypes = ["weather_shelter", "picnic_shelter"];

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
  { tags: { amenity: "shelter", shelter_type: "basic_hut" }, category: "wilderness_hut", rules: lipasHutRules },
  // Weather and picnic shelters are rest places, not overnight places; other types (public_transport, ...) are not imported.
  { tags: { amenity: "shelter", shelter_type: nonOvernightShelterTypes }, category: "day_shelter", rules: [kotaRule] },
  { tags: { amenity: "shelter", shelter_type: "lean_to" }, category: "lean_to", rules: shelterRules },
  { tags: { tourism: "camp_site" }, category: "camp_site", rules: nonOvernightNameRules },
  { tags: { leisure: "firepit" }, category: "campfire" },
  { tags: { tourism: "viewpoint" }, category: "viewpoint" },
  { tags: { amenity: "parking" }, category: "parking" },
  { tags: { amenity: "toilets" }, category: "toilet" },
  { tags: { amenity: "drinking_water" }, category: "water" },
];

/**
 * Service places (nearRouteOnlyCategories) whose OSM name is the text of a sign
 * ("Haukkalammen pysäköintialueen sisääntulotaulu") get no name: stages and
 * place lists then fall back to the category label. V30; the migration
 * 20261216000001_overnight_names.sql clears existing names.
 */
export const signTextNamePattern = "taulu|kyltti|opaste";

/**
 * Place name cleanup (import and migration 20261215000001_day_shelters.sql):
 * " / " becomes ", " and these category words are lower-cased unless they are
 * the first word ("Petikon Laavu" → "Petikon laavu"). Proper nouns stay.
 */
export const placeNameCategoryWords = [
  "laavu",
  "kota",
  "taukotupa",
  "päivätupa",
  "autiotupa",
  "varaustupa",
  "tupa",
  "nuotiopaikka",
  "tulipaikka",
  "telttailualue",
  "telttapaikka",
  "taukopaikka",
  "sääsuoja",
  "kammi",
  "grillikatos",
  "leiripaikka",
  "keittokatos",
  "grillipaikka",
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
