/**
 * Map and UI icons per place category (SPEC "Karttaikonit": own simple SVG
 * symbols). Angular style from the front-page sketch: a square badge with a
 * coloured border and a glyph drawn on a 24×24 grid with straight lines only.
 *
 * Shared by the MapLibre layer (rendered to bitmaps) and React components,
 * so keep this file free of DOM and React imports.
 */
import type { PlaceCategory } from "@/config/place-types";

type IconDef = {
  /** Glyph colour and badge border. */
  color: string;
  /** Glyph path(s) on a 24×24 grid, filled with evenodd. */
  glyph: string;
};

/** Theme colours (app/globals.css @theme). */
export const mapColors = {
  night: "#0a0f0d",
  forest: "#0e1512",
  line: "#28332c",
  snow: "#eef1ec",
  stone: "#7f8b83",
  mist: "#b3bdb6",
  ember: "#e8823a",
  aurora: "#8fe3c8",
  lichen: "#c3d1b0",
  lake: "#5ba8e8",
} as const;

export const categoryIcons: Record<PlaceCategory, IconDef> = {
  // Lean-to profile: a single sloping roof.
  lean_to: { color: mapColors.lichen, glyph: "M5 19 L5 6 L19 19 Z" },
  // Kota: tall cone with a door.
  kota: { color: mapColors.lichen, glyph: "M12 4 L19.5 19 H4.5 Z M12 13 L9.8 19 H14.2 Z" },
  // Wilderness hut: house.
  wilderness_hut: { color: mapColors.snow, glyph: "M4 11 L12 4.5 L20 11 V19 H4 Z" },
  // Reservable hut: house with a key-hole window.
  reservable_hut: {
    color: mapColors.snow,
    glyph: "M4 11 L12 4.5 L20 11 V19 H4 Z M10 11 H14 V13 L13 14 V17 H11 V14 L10 13 Z",
  },
  // Campfire: flame diamond on a log.
  campfire: { color: mapColors.ember, glyph: "M12 3.5 L16.5 11 L12 16 L7.5 11 Z M5 17.5 H19 V20 H5 Z" },
  // Camp site: tent with a door.
  camp_site: { color: mapColors.ember, glyph: "M2.5 19.5 L12 4.5 L21.5 19.5 Z M12 12 L9 19.5 H15 Z" },
  // Viewpoint: lookout tower.
  viewpoint: {
    color: mapColors.aurora,
    glyph: "M7 4 H17 V7.5 H14.5 L16 20 H13.6 L12.9 14 H11.1 L10.4 20 H8 L9.5 7.5 H7 Z",
  },
  // Parking: angular P.
  parking: { color: mapColors.mist, glyph: "M7 4 H15 L18 7 V11 L15 14 H10.5 V20 H7 Z M10.5 7 V11 H14 L14.8 10.2 V7.8 L14 7 Z" },
  // Toilet: angular WC.
  toilet: {
    color: mapColors.mist,
    glyph:
      "M2 7 H4.3 L5.2 13 L6.4 7 H7.8 L9 13 L9.9 7 H12.2 L10.3 17 H8.2 L7.1 11.6 L6 17 H3.9 Z M13.5 7 H21.5 V9.5 H16.2 V14.5 H21.5 V17 H13.5 Z",
  },
  // Water point: angular drop.
  water: { color: mapColors.lake, glyph: "M12 3.5 L18 12.5 L16 18.5 L12 20.5 L8 18.5 L6 12.5 Z" },
};

/** Badge sizes on a 24-unit grid around the glyph. */
const BADGE = 32;
const GLYPH_OFFSET = (BADGE - 24) / 2;

/**
 * Full badge SVG (square, border in category colour). `selected` fills the
 * badge with ember and draws the glyph in ink, like the selected place in SPEC.
 */
export function categoryBadgeSvg(category: PlaceCategory, selected = false): string {
  const { color, glyph } = categoryIcons[category];
  const fill = selected ? mapColors.ember : mapColors.night;
  const stroke = selected ? mapColors.snow : color;
  const glyphFill = selected ? mapColors.night : color;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE}" height="${BADGE}" viewBox="0 0 ${BADGE} ${BADGE}">` +
    `<rect x="1" y="1" width="${BADGE - 2}" height="${BADGE - 2}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` +
    `<path transform="translate(${GLYPH_OFFSET} ${GLYPH_OFFSET})" d="${glyph}" fill="${glyphFill}" fill-rule="evenodd"/>` +
    `</svg>`
  );
}

/** Cluster badge: square in the dominant category's colour; the count is drawn as text by MapLibre. */
export function clusterBadgeSvg(category: PlaceCategory): string {
  const { color } = categoryIcons[category];
  const size = 40;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect x="1" y="1" width="${size - 2}" height="${size - 2}" fill="${mapColors.forest}" fill-opacity="0.92" stroke="${color}" stroke-width="2"/>` +
    `<rect x="4" y="4" width="6" height="6" fill="${color}"/>` +
    `</svg>`
  );
}

export const badgeSize = BADGE;
