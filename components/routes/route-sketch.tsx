type LonLat = [number, number];
type Bbox = [number, number, number, number];

/**
 * Projects lon/lat lines into an SVG box (equirectangular, corrected for
 * latitude) and returns the path and a point projector.
 */
export function routeOutline(lines: LonLat[][], bbox: Bbox, width: number, height: number, padding: number) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const w = (maxLon - minLon) * k || 1e-6;
  const h = maxLat - minLat || 1e-6;
  const scale = Math.min((width - padding * 2) / w, (height - padding * 2) / h);
  const ox = (width - w * scale) / 2;
  const oy = (height - h * scale) / 2;
  const project = ([lon, lat]: LonLat) => [ox + (lon - minLon) * k * scale, oy + (maxLat - lat) * scale] as const;
  const d = lines
    .map((line) => line.map((p, i) => `${i ? "L" : "M"}${project(p).map((v) => v.toFixed(1)).join(" ")}`).join(""))
    .join("");
  return { d, project };
}

/** Line coordinates of a route geometry (LineString or MultiLineString). */
export function geometryLines(g: GeoJSON.Geometry): LonLat[][] {
  if (g.type === "LineString") return [g.coordinates as LonLat[]];
  if (g.type === "MultiLineString") return g.coordinates as LonLat[][];
  return [];
}

const W = 160;
const H = 120;

/**
 * Small drawing of a route's shape (no background map): the line in ember
 * and its overnight sites. Used on phones, where the results map is hidden.
 */
export function RouteSketch({
  geometry,
  bbox,
  points = [],
  className = "",
}: {
  geometry: GeoJSON.Geometry;
  bbox: Bbox;
  points?: LonLat[];
  className?: string;
}) {
  const { d, project } = routeOutline(geometryLines(geometry), bbox, W, H, 14);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className={`bg-forest ${className}`}>
      <path d={d} fill="none" stroke="var(--color-ember)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => {
        const [x, y] = project(p);
        return <rect key={i} x={x - 4} y={y - 4} width="8" height="8" fill="var(--color-snow)" stroke="var(--color-canopy)" strokeWidth="1.5" />;
      })}
    </svg>
  );
}
