"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { placeCategories } from "@/config/place-types";
import {
  addDataLayers,
  addIcons,
  collapseAttribution,
  LAYER_CLUSTERS,
  POINT_LAYERS,
  LAYER_SELECTED,
  loadMapStyle,
  loadMapLibre,
  mapLocale,
  selectedFilter,
  type MapClientConfig,
} from "@/lib/map/setup";

/** Small map on the place page: the place highlighted, neighbours clickable. */
export function PlaceMap({
  config,
  placeId,
  center,
  label,
}: {
  config: MapClientConfig;
  placeId: string;
  center: [number, number];
  label: string;
}) {
  const t = useTranslations("map");
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [lon, lat] = center;

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    (async () => {
      try {
        const [{ Map, NavigationControl, AttributionControl }, style] = await Promise.all([
          loadMapLibre(),
          loadMapStyle(),
        ]);
        if (cancelled || !containerRef.current) return;
        map = new Map({
          container: containerRef.current,
          style,
          center: [lon, lat],
          zoom: config.placeZoom,
          minZoom: config.minZoom,
          maxZoom: config.maxZoom,
          attributionControl: false,
          locale: mapLocale(t),
          cooperativeGestures: true,
          dragRotate: false,
        });
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.addControl(
          new AttributionControl({
            compact: true,
            customAttribution: [t("attributionMml"), t("attributionOsm"), t("attributionLipas")],
          }),
          "bottom-right",
        );
        // Size may change after first layout (short pages, full-page captures).
        map.once("load", () => map?.resize());
        map.once("style.load", async () => {
          if (!map) return;
          collapseAttribution(map);
          await addIcons(map);
          addDataLayers(map, config, placeCategories, { showRoutes: true });
          map.setFilter(LAYER_SELECTED, selectedFilter(placeId));
        });
        map.on("click", (e) => {
          if (!map) return;
          const [feature] = map.queryRenderedFeatures([e.point.x, e.point.y], {
            layers: [...POINT_LAYERS, LAYER_CLUSTERS],
          });
          const id = feature?.properties?.id;
          if (typeof id === "string" && id !== placeId) router.push(`/kohteet/${id}`);
        });
        map.on("mouseenter", POINT_LAYERS, () => map && (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", POINT_LAYERS, () => map && (map.getCanvas().style.cursor = ""));
      } catch (err) {
        console.error(err);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [config, placeId, lon, lat, router, t]);

  return (
    <div className="relative h-72 bg-forest md:h-96">
      <div ref={containerRef} className="h-full w-full" role="region" aria-label={label} />
      {failed && (
        <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-mist">
          {t("loadError")}
        </p>
      )}
    </div>
  );
}
