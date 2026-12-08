import { getTranslations } from "next-intl/server";

import { routeTitle } from "@/lib/routes/title";
import { getRouteForGpx } from "@/lib/routes/details";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function lines(g: GeoJSON.Geometry): GeoJSON.Position[][] {
  if (g.type === "LineString") return [g.coordinates];
  if (g.type === "MultiLineString") return g.coordinates;
  if (g.type === "GeometryCollection") return g.geometries.flatMap(lines);
  return [];
}

/** GPX 1.1 download: the route as a track, overnight places as waypoints. */
export async function GET(_req: Request, ctx: RouteContext<"/reitit/[slug]/gpx">) {
  const { slug } = await ctx.params;
  const route = await getRouteForGpx(slug);
  if (!route) return new Response("Not found", { status: 404 });

  const t = await getTranslations("route");
  const ts = await getTranslations("search");
  const tc = await getTranslations("categories");
  const name = routeTitle(route, ts);

  const wpts = route.stages
    .filter((s) => s.overnightType && (s.to || s.endPoint))
    .map((s) => {
      const p = s.endPoint!;
      const label = s.to?.name ?? (s.to ? tc(s.to.category) : ts(`overnightTypes.${s.overnightType!}`));
      return `  <wpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><name>${esc(
        t("gpxNight", { day: s.day, name: label }),
      )}</name></wpt>`;
    });

  const segs = lines(route.geometry).map(
    (coords) =>
      `    <trkseg>\n${coords
        .map(([lon, lat]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`)
        .join("\n")}\n    </trkseg>`,
  );

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Finhike.fi" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${esc(name)}</name>
    <copyright author="${esc(t("gpxCopyright"))}"/>
  </metadata>
${wpts.join("\n")}
  <trk>
    <name>${esc(name)}</name>
${segs.join("\n")}
  </trk>
</gpx>
`;
  return new Response(gpx, {
    headers: {
      "Content-Type": "application/gpx+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${route.slug}.gpx"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
