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
 * Generic colour mapping: lightness is inverted into these ranges and
 * saturation scaled down, keeping hues (water stays blue, forest green).
 */
export const darkMapping = {
  fill: { minL: 0.06, rangeL: 0.12, saturation: 0.35 },
  line: { minL: 0.12, rangeL: 0.16, saturation: 0.3 },
  text: { minL: 0.55, rangeL: 0.3, saturation: 0.45 },
} as const;

/**
 * Subtle green cast so the map matches the aurora glow of the page chrome.
 * Near-grey fill and line colours (saturation below `greyBelow` after the
 * dark mapping) take the aurora hue at `saturation`; coloured features
 * (water, roads) keep their hue. Labels are not tinted, for legibility.
 */
export const greenTint = { hue: 158, saturation: 0.22, greyBelow: 0.2 } as const;

/** Text halo colour for all labels (page background). */
export const labelHaloColor = "#0c1712";

/** Exact colours for key layers, by MML layer id and paint property. */
export const layerColorOverrides: Record<string, Record<string, string>> = {
  background: { "background-color": "#0c1712" },
  vesisto_alue: { "fill-color": "#11304a" },
  vesisto_alue_reuna: { "line-color": "#21485d" },
  vesisto_viiva: { "line-color": "#21485d" },
  korkeus_viiva: { "line-color": "#15261e" },
  rakennus: { "fill-color": "#1a2a23" },
};
