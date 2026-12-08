import type { PlaceCategory } from "@/config/place-types";
import { categoryIcons, mapColors } from "@/lib/map/category-icons";

/** Category badge as inline SVG (same drawing as the map icons). Decorative: pair with a text label. */
export function CategoryIcon({
  category,
  size = 24,
  className,
}: {
  category: PlaceCategory;
  size?: number;
  className?: string;
}) {
  const { color, glyph } = categoryIcons[category];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={className}
    >
      <rect x="1" y="1" width="30" height="30" fill={mapColors.night} stroke={color} strokeWidth="2" />
      <path transform="translate(4 4)" d={glyph} fill={color} fillRule="evenodd" />
    </svg>
  );
}
