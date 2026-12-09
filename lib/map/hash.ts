/**
 * /kartta link centred on a bounding box, in MapLibre's hash form
 * (#zoom/lat/lon). The zoom fits the larger side of the box with a margin.
 */
export function mapHashHref([minLon, minLat, maxLon, maxLat]: [number, number, number, number]): string {
  const lat = (minLat + maxLat) / 2;
  const lon = (minLon + maxLon) / 2;
  const k = Math.cos((lat * Math.PI) / 180);
  const span = Math.max((maxLon - minLon) * k, maxLat - minLat, 1e-4);
  // One world width (360°) at zoom 0; subtract one level for a margin around the box.
  const zoom = Math.min(15, Math.max(5, Math.log2(360 / span) - 1));
  return `/kartta#${zoom.toFixed(2)}/${lat.toFixed(5)}/${lon.toFixed(5)}`;
}
