/**
 * Map and UI icons per place category (SPEC "Karttaikonit": own simple SVG
 * symbols). A square badge with a dark glyph drawn on a 24×24 grid with
 * straight lines only. On the map overnight places have an off-white badge,
 * break spots and services a dimmer one, the selected place an ember one.
 *
 * Shared by the MapLibre layer (rendered to bitmaps) and React components,
 * so keep this file free of DOM and React imports.
 */
import { overnightCategories, type PlaceCategory } from "@/config/place-types";

type IconDef = {
  /** Glyph path(s) on a 24×24 grid, filled with evenodd. */
  glyph: string;
};

/** Map colours (dark map palette, config/map-style.ts; ember as on the site). */
export const mapColors = {
  night: "#161b18",
  snow: "#e8e4da",
  marker: "#f4f1ea",
  markerDim: "#b3afa6",
  ember: "#e8823a",
  park: "#7fa07a",
  /** National park names: green-grey, 7:1 on the land colour. */
  parkLabel: "#a9bfa3",
} as const;

export const categoryIcons: Record<PlaceCategory, IconDef> = {
  // Lean-to profile: a single sloping roof.
  lean_to: { glyph: "M5 19 L5 6 L19 19 Z" },
  // Kota: tall cone with a door.
  kota: { glyph: "M12 4 L19.5 19 H4.5 Z M12 13 L9.8 19 H14.2 Z" },
  // Wilderness hut: house.
  wilderness_hut: { glyph: "M4 11 L12 4.5 L20 11 V19 H4 Z" },
  // Reservable hut: house with a key-hole window.
  reservable_hut: {
    glyph: "M4 11 L12 4.5 L20 11 V19 H4 Z M10 11 H14 V13 L13 14 V17 H11 V14 L10 13 Z",
  },
  // Day shelter (taukotupa, weather shelter): flat roof on two posts.
  day_shelter: { glyph: "M3.5 8 H20.5 V11.5 H3.5 Z M5.5 11.5 H8 V19 H5.5 Z M16 11.5 H18.5 V19 H16 Z" },
  // Campfire: flame diamond on a log.
  campfire: { glyph: "M12 3.5 L16.5 11 L12 16 L7.5 11 Z M5 17.5 H19 V20 H5 Z" },
  // Camp site: tent with a door.
  camp_site: { glyph: "M2.5 19.5 L12 4.5 L21.5 19.5 Z M12 12 L9 19.5 H15 Z" },
  // Viewpoint: lookout tower.
  viewpoint: {
    glyph: "M7 4 H17 V7.5 H14.5 L16 20 H13.6 L12.9 14 H11.1 L10.4 20 H8 L9.5 7.5 H7 Z",
  },
  // Parking: angular P.
  parking: { glyph: "M7 4 H15 L18 7 V11 L15 14 H10.5 V20 H7 Z M10.5 7 V11 H14 L14.8 10.2 V7.8 L14 7 Z" },
  // Toilet: angular WC.
  toilet: {
    glyph:
      "M2 7 H4.3 L5.2 13 L6.4 7 H7.8 L9 13 L9.9 7 H12.2 L10.3 17 H8.2 L7.1 11.6 L6 17 H3.9 Z M13.5 7 H21.5 V9.5 H16.2 V14.5 H21.5 V17 H13.5 Z",
  },
  // Water point: angular drop.
  water: { glyph: "M12 3.5 L18 12.5 L16 18.5 L12 20.5 L8 18.5 L6 12.5 Z" },
};

/** Badge size on a 24-unit grid around the glyph. */
const BADGE = 34;
const GLYPH_OFFSET = (BADGE - 24) / 2;

export const isOvernightCategory = (c: PlaceCategory) => overnightCategories.includes(c);

/**
 * Map badge SVG: off-white (overnight) or dimmer (other) square with a dark
 * glyph and a thin dark edge; `selected` is ember.
 */
export function categoryBadgeSvg(category: PlaceCategory, selected = false): string {
  const { glyph } = categoryIcons[category];
  const fill = selected ? mapColors.ember : isOvernightCategory(category) ? mapColors.marker : mapColors.markerDim;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE}" height="${BADGE}" viewBox="0 0 ${BADGE} ${BADGE}">` +
    `<rect x="1" y="1" width="${BADGE - 2}" height="${BADGE - 2}" fill="${fill}" stroke="${mapColors.night}" stroke-width="2"/>` +
    `<path transform="translate(${GLYPH_OFFSET} ${GLYPH_OFFSET})" d="${glyph}" fill="${mapColors.night}" fill-rule="evenodd"/>` +
    `</svg>`
  );
}

export const badgeSize = BADGE;
