"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { useInView } from "@/components/use-in-view";
import { collapseAttribution, loadDarkStyle, loadMapLibre, mapLocale } from "@/lib/map/setup";

type LonLat = [number, number];

const ROUTE_COLOR = "#e8823a"; // ember
const SITE_COLOR = "#eef1ec"; // snow
const FIT_PADDING = 28;
const SVG_W = 400;
const SVG_H = 260;

/** Route outline in SVG (shown at once, and until the map has loaded). */
function useOutline(line: LonLat[], bbox: [number, number, number, number]) {
  return useMemo(() => {
    const [minLon, minLat, maxLon, maxLat] = bbox;
    const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
    const w = (maxLon - minLon) * k || 1e-6;
    const h = maxLat - minLat || 1e-6;
    const scale = Math.min((SVG_W - FIT_PADDING * 2) / w, (SVG_H - FIT_PADDING * 2) / h);
    const ox = (SVG_W - w * scale) / 2;
    const oy = (SVG_H - h * scale) / 2;
    const project = ([lon, lat]: LonLat) => [ox + (lon - minLon) * k * scale, oy + (maxLat - lat) * scale] as const;
    const d = line.map((p, i) => `${i ? "L" : "M"}${project(p).map((v) => v.toFixed(1)).join(" ")}`).join("");
    return { d, project };
  }, [line, bbox]);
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
        const [{ Map, AttributionControl }, style] = await Promise.all([loadMapLibre(), loadDarkStyle()]);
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
        });
        map.once("idle", () => !cancelled && setLoaded(true));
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
    <div ref={ref} role="figure" aria-label={label} className="relative aspect-[400/260] w-full overflow-hidden bg-forest">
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
