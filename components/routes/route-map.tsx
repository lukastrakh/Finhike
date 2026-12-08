"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useInView } from "@/components/use-in-view";
import { placeCategories } from "@/config/place-types";
import { mapColors } from "@/lib/map/category-icons";
import {
  addDataLayers,
  addIcons,
  collapseAttribution,
  LAYER_CLUSTERS,
  LAYER_POINTS,
  loadDarkStyle,
  loadMapLibre,
  mapLocale,
  type MapClientConfig,
} from "@/lib/map/setup";

/** Route page map: the route line over the dark map, places clickable. */
export function RouteMap({
  config,
  geometry,
  bbox,
  label,
}: {
  config: MapClientConfig;
  geometry: GeoJSON.Geometry;
  bbox: [number, number, number, number];
  label: string;
}) {
  const t = useTranslations("map");
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // On phones the map is below the fold: load MapLibre only when it nears the viewport.
  const { ref: wrapRef, inView } = useInView<HTMLDivElement>("300px");

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    (async () => {
      try {
        const [{ Map, NavigationControl, AttributionControl, ScaleControl }, style] = await Promise.all([
          loadMapLibre(),
          loadDarkStyle(),
        ]);
        if (cancelled || !containerRef.current) return;
        map = new Map({
          container: containerRef.current,
          style,
          bounds: [
            [bbox[0], bbox[1]],
            [bbox[2], bbox[3]],
          ],
          fitBoundsOptions: { padding: config.fitPaddingPx },
          minZoom: config.minZoom,
          maxZoom: config.maxZoom,
          attributionControl: false,
          locale: mapLocale(t),
          cooperativeGestures: true,
          dragRotate: false,
        });
        map.touchZoomRotate.disableRotation();
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
        map.addControl(
          new AttributionControl({
            compact: true,
            customAttribution: [t("attributionMml"), t("attributionOsm"), t("attributionLipas")],
          }),
          "bottom-right",
        );
        map.once("style.load", async () => {
          if (!map) return;
          collapseAttribution(map);
          await addIcons(map);
          // Marked routes hidden: the route itself is drawn in their colour.
          addDataLayers(map, config, placeCategories, { showRoutes: false, labelsFromZoom: config.clusterMaxZoom + 1 });
          map.addSource("route", { type: "geojson", data: { type: "Feature", geometry, properties: {} } });
          const layout = { "line-join": "round", "line-cap": "round" } as const;
          map.addLayer(
            { id: "route-casing", type: "line", source: "route", layout, paint: { "line-color": mapColors.night, "line-width": 8 } },
            LAYER_CLUSTERS,
          );
          map.addLayer(
            { id: "route-line", type: "line", source: "route", layout, paint: { "line-color": mapColors.ember, "line-width": 4.5 } },
            LAYER_CLUSTERS,
          );
        });
        map.on("click", (e) => {
          if (!map) return;
          const [feature] = map.queryRenderedFeatures([e.point.x, e.point.y], { layers: [LAYER_POINTS] });
          const id = feature?.properties?.id;
          if (typeof id === "string") router.push(`/kohteet/${id}`);
        });
        map.on("mouseenter", LAYER_POINTS, () => map && (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", LAYER_POINTS, () => map && (map.getCanvas().style.cursor = ""));
      } catch (err) {
        console.error(err);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [inView, config, geometry, bbox, router, t]);

  return (
    <div ref={wrapRef} className="relative h-[360px] border border-line bg-forest md:h-[460px]">
      <div ref={containerRef} className="h-full w-full" role="region" aria-label={label} />
      {failed && (
        <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-mist">
          {t("loadError")}
        </p>
      )}
    </div>
  );
}
