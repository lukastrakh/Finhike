/** Angular line icons for the navigation (square caps and joins, no emoji). */
type IconProps = { className?: string };

const base = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
  "aria-hidden": true,
};

/** Trips: a trail between two points. */
export function TripsIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="3" width="5" height="5" />
      <rect x="16" y="16" width="5" height="5" />
      <path d="M8 5.5h6l-4 6h4l-4 4.5h6" />
    </svg>
  );
}

/** Map: folded sheet. */
export function MapIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z" />
      <path d="M9 3v16M15 5v16" />
    </svg>
  );
}

/** Guides: open book. */
export function GuidesIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3 5h6l3 2 3-2h6v14h-6l-3 2-3-2H3z" />
      <path d="M12 7v14" />
    </svg>
  );
}

/** Own trips: flag on a pole. */
export function OwnIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M5 21V3" />
      <path d="M5 4h13l-3 4 3 4H5" />
    </svg>
  );
}

export function ChevronIcon({ className }: IconProps) {
  return (
    <svg {...base} width={14} height={14} className={className}>
      <path d="M5 9l7 7 7-7" />
    </svg>
  );
}
