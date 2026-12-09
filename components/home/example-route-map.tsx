"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { routeOutline } from "@/components/routes/route-sketch";
import { useInView } from "@/components/use-in-view";
import { darkPalette } from "@/config/map-style";
import { collapseAttribution, loadMapStyle, loadMapLibre, mapLocale } from "@/lib/map/setup";

type LonLat = [number, number];

const ROUTE_COLOR = "#e8823a"; // ember
const SITE_COLOR = "#eef1ec"; // snow
const FIT_PADDING = 28;
const SVG_W = 400;
const SVG_H = 260;

/** Route outline in SVG (shown at once, and until the map has loaded). */
function useOutline(line: LonLat[], bbox: [number, number, number, number]) {
  return useMemo(() => routeOutline([line], bbox, SVG_W, SVG_H, FIT_PADDING), [line, bbox]);
}

/**
 * Small, non-interactive map of the home page example route: the route in
 * ember and its overnight sites. MapLibre loads only when the map nears the
 * viewport; until then (and if it fails) an SVG outline is shown.
 */
export function ExampleRouteMap({
  line,
  overnights,
  bbox,
  label,
}: {
  line: LonLat[];
  overnights: { point: LonLat; name: string | null }[];
  bbox: [number, number, number, number];
  label: string;
}) {
  const tm = useTranslations("map");
  const { ref, inView } = useInView<HTMLDivElement>("300px");
  const containerRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const outline = useOutline(line, bbox);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    (async () => {
      try {
        const [{ Map, AttributionControl }, style] = await Promise.all([loadMapLibre(), loadMapStyle()]);
        if (cancelled || !containerRef.current) return;
        map = new Map({
          container: containerRef.current,
          style,
          bounds: bbox,
          fitBoundsOptions: { padding: FIT_PADDING },
          interactive: false,
          attributionControl: false,
          locale: mapLocale(tm),
        });
        map.addControl(
          new AttributionControl({ compact: true, customAttribution: [tm("attributionMml"), tm("attributionOsm"), tm("attributionLipas")] }),
          "bottom-right",
        );
        map.once("style.load", () => {
          if (!map) return;
          collapseAttribution(map);
          map.addSource("example-route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } } });
          map.addSource("example-sites", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: overnights.map((o) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: o.point } })),
            },
          });
          map.addLayer({ id: "example-route", type: "line", source: "example-route", paint: { "line-color": ROUTE_COLOR, "line-width": 3 }, layout: { "line-join": "round" } });
          map.addLayer({
            id: "example-sites",
            type: "circle",
            source: "example-sites",
            paint: { "circle-radius": 6, "circle-color": "#0a0f0d", "circle-stroke-color": SITE_COLOR, "circle-stroke-width": 3 },
          });
          // Show the map at once with the dark land colour; tiles fill in as they arrive.
          // (Waiting for "idle" kept the SVG on screen when a tile was slow or failed, e.g. on phones.)
          if (!cancelled) setLoaded(true);
        });
      } catch (err) {
        console.error(err);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [inView, bbox, line, overnights, tm]);

  return (
    <div ref={ref} role="figure" aria-label={label} className="relative aspect-[400/260] w-full overflow-hidden" style={{ backgroundColor: darkPalette.land }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${loaded ? "opacity-0" : "opacity-100"}`}
      >
        <path d={outline.d} fill="none" stroke={ROUTE_COLOR} strokeWidth="2.5" strokeLinejoin="round" />
        {overnights.map((o, i) => {
          const [x, y] = outline.project(o.point);
          return <circle key={i} cx={x} cy={y} r="5" fill="#0a0f0d" stroke={SITE_COLOR} strokeWidth="2.5" />;
        })}
      </svg>
      <div ref={containerRef} className={`h-full w-full transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
