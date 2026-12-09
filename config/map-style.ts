/**
 * MML background map endpoints and the dark recolouring of its style
 * (SPEC "Kartta": MML open background map; dark theme decision 7.12.2026).
 *
 * The MML style (vector tiles v20, Finnish labels) is fetched server-side and
 * every colour is mapped to the dark palette; the layer overrides below win
 * over the generic mapping. Tiles and glyphs go through our own route
 * handlers so the API key never reaches the browser.
 */

const MML_BASE = "https://avoin-karttakuva.maanmittauslaitos.fi";

export const mmlEndpoints = {
  style: `${MML_BASE}/vectortiles/stylejson/v20/taustakartta.json`,
  tile: (z: number, x: number, y: number) =>
    `${MML_BASE}/vectortiles/taustakartta/wmts/1.0.0/taustakartta/default/v20/WGS84_Pseudo-Mercator/${z}/${y}/${x}.pbf`,
  glyphs: (fontstack: string, range: string) =>
    `${MML_BASE}/vectortiles/glyphs/${encodeURIComponent(fontstack)}/${range}.pbf`,
};

/** Replaced by the browser with its own origin (MapLibre needs absolute tile URLs). */
export const ORIGIN_PLACEHOLDER = "{origin}";

/** Name of the background source in the rewritten style. */
export const backgroundSourceId = "taustakartta";

/**
 * Dark map palette (all site maps, decision 9.12.2026): charcoal land,
 * muted grey-blue water, subtle warm grey roads and borders, off-white
 * labels (water names a little dimmer). No turquoise or mint.
 */
export const darkPalette = {
  land: "#161b18",
  water: "#24333b",
  waterEdge: "#2d3e47",
  wetland: "#1d2629",
  building: "#202522",
  roadCasing: "#2a2c28",
  roadFill: "#3a3833",
  path: "#36342f",
  border: "#4d4943",
  label: "#e8e4da",
  labelWater: "#a9b5ba",
  labelTerrain: "#c9c4b8",
  labelRoad: "#b8b2a6",
  park: "#7fa07a",
} as const;

/**
 * Generic colour mapping for layers without an exact colour below:
 * lightness inverted into these ranges, saturation scaled down.
 */
export const darkMapping = {
  fill: { minL: 0.09, rangeL: 0.04, saturation: 0.15 },
  line: { minL: 0.18, rangeL: 0.1, saturation: 0.12 },
  text: { minL: 0.72, rangeL: 0.18, saturation: 0.2 },
} as const;

/** Near-grey fills and lines (saturation below `greyBelow`) take this warm hue. */
export const warmTint = { hue: 40, saturation: 0.06, greyBelow: 0.2 } as const;

/** Text halo colour for all labels (the land colour). */
export const labelHaloColor = darkPalette.land;

const p = darkPalette;
const terrainLabel = ["match", ["get", "teema"], "Vedet", p.labelWater, p.labelTerrain];

/**
 * Exact paint for MML layers by layer id (road lines come in many bridge and
 * tunnel levels and are matched by pattern in roadLineColor).
 */
export const layerPaintOverrides: Record<string, Record<string, unknown>> = {
  background: { "background-color": p.land },
  maasto_alue: {
    "fill-color": [
      "match",
      ["get", "kohdeluokka"],
      [35421, 35422, 35401],
      p.wetland,
      [34700, 38600],
      "#1d211e",
      [38300, 38700],
      "#1a1f1d",
      [39120],
      "#1c1e19",
      "hsla(0, 0%, 0%, 0)",
    ],
  },
  taajamaalue: { "fill-color": "hsla(40, 6%, 16%, 0.5)" },
  maankaytto: { "fill-color": ["match", ["get", "kohdeluokka"], [32611, 32800, 34300], "#1a1d19", [32200, 32612, 32900, 33100], "#181d19", "hsla(0, 0%, 0%, 0)"] },
  vesisto_alue: { "fill-color": p.water },
  vesisto_alue_reuna: { "line-color": p.waterEdge },
  vesisto_viiva: { "line-color": p.waterEdge },
  maastoaluereuna: { "line-color": p.roadCasing },
  keinotekoinen_rantaviiva: { "line-color": p.waterEdge },
  rakennus: { "fill-color": p.building, "fill-outline-color": p.roadCasing },
  hallintorajat: { "line-color": p.border, "line-opacity": 0.7 },
  rakennelmat: { "line-color": p.roadFill },
  "lautta ja lossi": { "line-color": p.waterEdge },
  "laiva ja venevaylat": { "line-color": p.waterEdge },
  tienimet: { "text-color": p.labelRoad },
  nimisto: { "text-color": ["match", ["get", "teema"], "Vedet", p.labelWater, p.label] },
  "nimisto-maasto-vedet": { "text-color": terrainLabel },
  nimisto_kunnat: { "text-color": p.label },
};

/** Road and path lines by id pattern (casing, fill, paths, cycle ways). */
export const roadLineColor = (id: string): string | null => {
  if (/_reuna/.test(id)) return p.roadCasing;
  if (/_taytto/.test(id)) return /rautatie/.test(id) ? p.roadCasing : p.roadFill;
  if (/^(ajotie|ajopolku|polku|kavely|tiet tunnelissa)/.test(id)) return p.path;
  return null;
};

/** MML layers left out: our own national park labels replace these. */
export const hiddenLayers = ["nimisto_luonnopuistot"];
