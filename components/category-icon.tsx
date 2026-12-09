import type { PlaceCategory } from "@/config/place-types";
import { categoryIcons } from "@/lib/map/category-icons";

/**
 * Category badge as inline SVG (same glyphs as the map icons), in the page
 * theme: surface fill, text-coloured glyph. Decorative: pair with a text label.
 */
export function CategoryIcon({
  category,
  size = 24,
  className,
}: {
  category: PlaceCategory;
  size?: number;
  className?: string;
}) {
  const { glyph } = categoryIcons[category];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={className}
    >
      <rect x="1" y="1" width="30" height="30" fill="var(--color-canopy)" stroke="var(--color-line-strong)" strokeWidth="2" />
      <path transform="translate(4 4)" d={glyph} fill="var(--color-snow)" fillRule="evenodd" />
    </svg>
  );
}
