"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useInView } from "@/components/use-in-view";
import { mapColors } from "@/lib/map/category-icons";
import { collapseAttribution, loadMapLibre, loadMapStyle, mapLocale } from "@/lib/map/setup";
import type { RouteResult } from "@/lib/search/types";

const ROUTE_SOURCE = "plan-route";
const SITES_SOURCE = "plan-sites";
const FIT_PADDING = 48;
const FIT_MAX_ZOOM = 13;
const FIT_DURATION_MS = 400;

const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function routeData(route: RouteResult | null): GeoJSON.FeatureCollection {
  return route ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: route.geometry }] } : empty;
}

function sitesData(route: RouteResult | null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (route?.stages ?? []).flatMap((s) =>
      s.point ? [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: s.point } }] : [],
    ),
  };
}

/**
 * Map beside the /suunnittele results: only the plan under the pointer (or
 * the chosen one) in ember with its overnight sites. No places or clusters.
 * MapLibre loads when the map is on screen (it is hidden on phones).
 */
export function ResultsMap({ route, label }: { route: RouteResult | null; label: string }) {
  const tm = useTranslations("map");
  const { ref, inView } = useInView<HTMLDivElement>("200px");
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const routeRef = useRef(route);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    (async () => {
      try {
        const [{ Map, AttributionControl, NavigationControl }, style] = await Promise.all([loadMapLibre(), loadMapStyle()]);
        if (cancelled || !containerRef.current) return;
        const first = routeRef.current;
        map = new Map({
          container: containerRef.current,
          style,
          ...(first ? { bounds: first.bbox, fitBoundsOptions: { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM } } : {}),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          locale: mapLocale(tm),
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.addControl(
          new AttributionControl({
            compact: true,
            customAttribution: [tm("attributionMml"), tm("attributionOsm"), tm("attributionLipas")],
          }),
          "bottom-right",
        );
        map.once("style.load", () => {
          if (!map) return;
          collapseAttribution(map);
          map.addSource(ROUTE_SOURCE, { type: "geojson", data: routeData(routeRef.current) });
          map.addSource(SITES_SOURCE, { type: "geojson", data: sitesData(routeRef.current) });
          const layout = { "line-join": "round", "line-cap": "round" } as const;
          map.addLayer({ id: "plan-route-casing", type: "line", source: ROUTE_SOURCE, layout, paint: { "line-color": mapColors.night, "line-width": 8 } });
          map.addLayer({ id: "plan-route", type: "line", source: ROUTE_SOURCE, layout, paint: { "line-color": mapColors.ember, "line-width": 4 } });
          map.addLayer({
            id: "plan-sites",
            type: "circle",
            source: SITES_SOURCE,
            paint: { "circle-radius": 6, "circle-color": mapColors.night, "circle-stroke-color": mapColors.snow, "circle-stroke-width": 3 },
          });
          setReady(true);
        });
      } catch (err) {
        console.error(err);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [inView, tm]);

  // Show the current plan and fit the map to it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getSource<GeoJSONSource>(ROUTE_SOURCE)?.setData(routeData(route));
    map.getSource<GeoJSONSource>(SITES_SOURCE)?.setData(sitesData(route));
    if (!route) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.fitBounds(route.bbox, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, duration: reduce ? 0 : FIT_DURATION_MS });
  }, [route, ready]);

  return (
    <div ref={ref} className="relative h-full w-full bg-forest">
      <div ref={containerRef} className="h-full w-full" role="region" aria-label={label} />
    </div>
  );
}
