/** Number of filled bars per difficulty level. */
const LEVEL = { easy: 1, moderate: 2, hard: 3 } as const;
const HEIGHTS = ["h-[6px]", "h-[9px]", "h-[12px]"] as const;

/**
 * Difficulty as 1–3 rising bars (the site's own mark, no traffic-light
 * colours). Decorative: always shown next to the text label.
 */
export function DifficultyMark({ level, className = "" }: { level: keyof typeof LEVEL; className?: string }) {
  const filled = LEVEL[level];
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-end gap-[2px] ${className}`}>
      {HEIGHTS.map((h, i) => (
        <span key={h} className={`w-[3px] ${h} ${i < filled ? "bg-accent" : "bg-stone/40"}`} />
      ))}
    </span>
  );
}
