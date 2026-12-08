"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { useInView } from "@/components/use-in-view";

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

type LocateState = "idle" | "locating" | "located" | "denied";

/**
 * Home page "Lähelläsi nyt": lean-tos, kotas, huts and routes. Starts with
 * the whole of Finland; zooms to the visitor when they allow location (at
 * once if the permission was already granted, otherwise from the button).
 */
export function NearbyMap({ config }: { config: MapClientConfig }) {
  const t = useTranslations("home");
  const tm = useTranslations("map");
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  // MapLibre is large: load it only when the map nears the viewport.
  const { ref: wrapRef, inView } = useInView<HTMLDivElement>("400px");
  const mapRef = useRef<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [locate, setLocate] = useState<LocateState>("idle");

  const flyToVisitor = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocate("denied");
      return;
    }
    setLocate("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocate("located");
        mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: config.nearbyZoom, essential: true });
      },
      () => setLocate("denied"),
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 15_000 },
    );
  }, [config.nearbyZoom]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    (async () => {
      try {
        const [{ Map, NavigationControl, AttributionControl }, style] = await Promise.all([loadMapLibre(), loadDarkStyle()]);
        if (cancelled || !containerRef.current) return;
        map = new Map({
          container: containerRef.current,
          style,
          bounds: config.finlandBounds,
          minZoom: config.minZoom,
          maxZoom: config.maxZoom,
          maxBounds: config.maxBounds,
          attributionControl: false,
          locale: mapLocale(tm),
          cooperativeGestures: true,
          dragRotate: false,
        });
        mapRef.current = map;
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.addControl(
          new AttributionControl({ compact: true, customAttribution: [tm("attributionMml"), tm("attributionOsm"), tm("attributionLipas")] }),
          "bottom-right",
        );
        map.once("style.load", async () => {
          if (!map) return;
          collapseAttribution(map);
          await addIcons(map);
          addDataLayers(map, config, config.nearbyCategories, { showRoutes: true, labelsFromZoom: config.clusterMaxZoom + 1 });
        });
        map.on("click", (e) => {
          if (!map) return;
          const [feature] = map.queryRenderedFeatures([e.point.x, e.point.y], { layers: [LAYER_POINTS, LAYER_CLUSTERS] });
          if (!feature) return;
          if (feature.layer.id === LAYER_CLUSTERS && feature.geometry.type === "Point") {
            map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom: map.getZoom() + config.clusterZoomStep });
            return;
          }
          const id = feature.properties?.id;
          if (typeof id === "string") router.push(`/kohteet/${id}`);
        });
        for (const layer of [LAYER_POINTS, LAYER_CLUSTERS]) {
          map.on("mouseenter", layer, () => map && (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => map && (map.getCanvas().style.cursor = ""));
        }
        // Location only when the visitor has already allowed it; never prompt on load.
        try {
          const status = await navigator.permissions?.query({ name: "geolocation" });
          if (!cancelled && status?.state === "granted") flyToVisitor();
        } catch {
          // Permissions API missing: wait for the button.
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      mapRef.current = null;
      map?.remove();
    };
  }, [inView, config, router, tm, flyToVisitor]);

  const status =
    locate === "locating" ? t("nearLocating") : locate === "located" ? t("nearLocated") : locate === "denied" ? t("nearDenied") : "";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={flyToVisitor}
          disabled={locate === "locating"}
          className="inline-flex min-h-11 items-center gap-2 border border-line-strong px-4 text-sm font-medium text-snow hover:border-snow disabled:opacity-60"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
            <rect x="8" y="8" width="8" height="8" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
          </svg>
          {t("nearLocate")}
        </button>
        <p role="status" aria-live="polite" className="text-sm text-mist">
          {status}
        </p>
        <Link href="/kartta" className="ml-auto inline-flex min-h-11 items-center text-sm font-medium text-mist hover:text-ember">
          {t("nearOpenMap")}
        </Link>
      </div>
      <div ref={wrapRef} className="relative h-[420px] border border-line bg-forest md:h-[520px]">
        <div ref={containerRef} className="h-full w-full" role="region" aria-label={t("nearMapLabel")} />
        {failed && (
          <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-mist">
            {tm("loadError")}
          </p>
        )}
      </div>
    </div>
  );
}
