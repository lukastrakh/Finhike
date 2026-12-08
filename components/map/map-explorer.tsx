"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap, MapGeoJSONFeature, VectorTileSource } from "maplibre-gl";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CategoryIcon } from "@/components/category-icon";
import { placeCategories, type PlaceCategory } from "@/config/place-types";
import {
  addDataLayers,
  addIcons,
  collapseAttribution,
  isPlaceCategory,
  LAYER_CLUSTERS,
  LAYER_POINTS,
  LAYER_ROUTES,
  LAYER_SELECTED,
  loadDarkStyle,
  loadMapLibre,
  mapLocale,
  PLACES_SOURCE,
  placesTileUrl,
  selectedFilter,
  type MapClientConfig,
} from "@/lib/map/setup";

type Selected = { id: string; category: PlaceCategory; name: string | null };

const STORAGE_KEY = "finhike.map.layers.v1";

const categoryGroups: { key: "overnight" | "day" | "services"; items: PlaceCategory[] }[] = [
  { key: "overnight", items: ["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site"] },
  { key: "day", items: ["campfire", "viewpoint"] },
  { key: "services", items: ["parking", "toilet", "water"] },
];

type StoredLayers = { categories: PlaceCategory[]; routes: boolean };

function readStored(): StoredLayers | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLayers>;
    if (!Array.isArray(parsed.categories)) return null;
    return {
      categories: parsed.categories.filter(isPlaceCategory),
      routes: parsed.routes !== false,
    };
  } catch {
    return null;
  }
}

function writeStored(value: StoredLayers) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode); layers just won't persist.
  }
}

export function MapExplorer({ config }: { config: MapClientConfig }) {
  const t = useTranslations("map");
  const tc = useTranslations("categories");
  const tg = useTranslations("categoryGroups");

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [categories, setCategories] = useState<Set<PlaceCategory>>(() => new Set(config.defaultCategories));
  const [showRoutes, setShowRoutes] = useState(true);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [zoom, setZoom] = useState(config.initialZoom);
  const [panelOpen, setPanelOpen] = useState(false);
  const restoredRef = useRef(false);

  // Restore the visitor's layer choice after mount (localStorage is browser-only).
  useEffect(() => {
    const stored = readStored();
    restoredRef.current = true;
    if (!stored) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from storage
    setCategories(new Set(stored.categories));
    setShowRoutes(stored.routes);
  }, []);

  // Latest layer choice for the map's load handler (created once, below).
  const stateRef = useRef({ categories, showRoutes });
  useEffect(() => {
    stateRef.current = { categories, showRoutes };
  }, [categories, showRoutes]);

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;

    (async () => {
      try {
        const [{ Map, NavigationControl, GeolocateControl, AttributionControl, ScaleControl }, style] =
          await Promise.all([loadMapLibre(), loadDarkStyle()]);
        if (cancelled || !containerRef.current) return;

        map = new Map({
          container: containerRef.current,
          style,
          center: config.initialCenter,
          zoom: config.initialZoom,
          minZoom: config.minZoom,
          maxZoom: config.maxZoom,
          maxBounds: [
            [config.maxBounds[0], config.maxBounds[1]],
            [config.maxBounds[2], config.maxBounds[3]],
          ],
          hash: true,
          attributionControl: false,
          locale: mapLocale(t),
          dragRotate: false,
          pitchWithRotate: false,
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();

        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.addControl(
          new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }),
          "top-right",
        );
        map.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");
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
          const { categories: cats, showRoutes: routes } = stateRef.current;
          addDataLayers(map, config, cats, { showRoutes: routes, labelsFromZoom: config.clusterMaxZoom + 1 });
          setZoom(map.getZoom());
          setStatus("ready");
        });
        map.on("zoomend", () => map && setZoom(map.getZoom()));
        map.on("error", (e) => {
          // Single tile failures are not fatal; only a failed style is.
          if (!map?.isStyleLoaded() && (e.error as { status?: number } | undefined)?.status !== 204) {
            console.error(e.error);
          }
        });

        const featureAt = (layers: string[], point: { x: number; y: number }): MapGeoJSONFeature | undefined =>
          map?.queryRenderedFeatures([point.x, point.y], { layers }).at(0);

        map.on("click", (e) => {
          if (!map) return;
          const cluster = featureAt([LAYER_CLUSTERS], e.point);
          if (cluster && cluster.geometry.type === "Point") {
            map.easeTo({
              center: cluster.geometry.coordinates as [number, number],
              zoom: Math.min(map.getZoom() + config.clusterZoomStep, config.maxZoom),
            });
            return;
          }
          const point = featureAt([LAYER_SELECTED, LAYER_POINTS], e.point);
          const props = point?.properties;
          if (props && typeof props.id === "string" && isPlaceCategory(props.category)) {
            setSelected({ id: props.id, category: props.category, name: typeof props.name === "string" ? props.name : null });
            return;
          }
          setSelected(null);
        });

        for (const layer of [LAYER_CLUSTERS, LAYER_POINTS, LAYER_SELECTED]) {
          map.on("mouseenter", layer, () => map && (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => map && (map.getCanvas().style.cursor = ""));
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // The map is created once; config and translations are stable for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Category toggles → new tile URL (tiles are filtered and clustered server-side).
  useEffect(() => {
    if (status !== "ready") return;
    const source = mapRef.current?.getSource<VectorTileSource>(PLACES_SOURCE);
    source?.setTiles([placesTileUrl(categories)]);
    if (restoredRef.current) writeStored({ categories: [...categories], routes: showRoutes });
  }, [categories, showRoutes, status]);

  useEffect(() => {
    if (status !== "ready") return;
    mapRef.current?.setLayoutProperty(LAYER_ROUTES, "visibility", showRoutes ? "visible" : "none");
  }, [showRoutes, status]);

  useEffect(() => {
    if (status !== "ready") return;
    mapRef.current?.setFilter(LAYER_SELECTED, selectedFilter(selected?.id ?? null));
  }, [selected, status]);

  const toggleCategory = useCallback((cat: PlaceCategory) => {
    setCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  }, []);

  const isDefault = useMemo(
    () =>
      showRoutes &&
      categories.size === config.defaultCategories.length &&
      config.defaultCategories.every((c) => categories.has(c)),
    [categories, showRoutes, config.defaultCategories],
  );

  const selectedName = selected
    ? (selected.name ?? t("unnamed", { category: tc(selected.category).toLowerCase() }))
    : null;

  return (
    <div className="relative flex h-full min-h-0 flex-col md:flex-row">
      {/* Side panel (desktop) / bottom sheet (mobile) */}
      <aside
        aria-label={t("layers")}
        className="order-2 flex max-h-[70dvh] flex-col border-t border-line bg-forest aurora-glow-panel md:order-1 md:max-h-none md:w-[340px] md:shrink-0 md:border-t-0 md:border-r"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3 md:py-5">
          <h1 className="font-heading text-lg font-extrabold uppercase tracking-wide md:text-xl">{t("title")}</h1>
          <button
            type="button"
            className="min-h-11 border border-line-strong px-4 text-sm font-medium text-mist md:hidden"
            aria-expanded={panelOpen}
            aria-controls="map-layers"
            onClick={() => setPanelOpen((v) => !v)}
          >
            {panelOpen ? t("panelClose") : t("panelOpen")}
          </button>
        </div>

        {selected && (
          <section aria-label={t("selected")} className="mx-5 mb-4 border border-ember bg-canopy p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <CategoryIcon category={selected.category} size={32} />
                <div>
                  <div className="eyebrow text-[0.6875rem] text-stone">{tc(selected.category)}</div>
                  <h2 className="font-heading text-base font-bold uppercase leading-tight">{selectedName}</h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex min-h-11 min-w-11 items-center justify-center text-xl text-stone hover:text-snow"
                aria-label={t("closeSelection")}
              >
                ×
              </button>
            </div>
            <Link
              href={`/kohteet/${selected.id}`}
              className="mt-4 inline-flex min-h-11 items-center bg-snow px-5 text-sm font-semibold text-ink hover:bg-ember"
            >
              {t("openPlace")}
            </Link>
          </section>
        )}

        <div
          id="map-layers"
          className={`${panelOpen ? "flex" : "hidden"} min-h-0 flex-col gap-6 overflow-y-auto px-5 pb-6 md:flex`}
        >
          {categoryGroups.map((group) => (
            <fieldset key={group.key}>
              <legend className="eyebrow mb-2 text-[0.6875rem] text-stone">{tg(group.key)}</legend>
              <ul className="flex flex-col">
                {group.items.map((cat) => {
                  const on = categories.has(cat);
                  return (
                    <li key={cat} className="-mt-px">
                      <label
                        className={`flex min-h-11 cursor-pointer items-center gap-3 border px-3 text-sm ${
                          on ? "relative z-10 border-line-strong bg-canopy text-snow" : "border-line text-stone"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--color-ember)]"
                          checked={on}
                          onChange={() => toggleCategory(cat)}
                        />
                        <CategoryIcon category={cat} size={22} className={on ? "" : "opacity-50"} />
                        <span>{tc(cat)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}

          <fieldset>
            <legend className="eyebrow mb-2 text-[0.6875rem] text-stone">{t("layers")}</legend>
            <label
              className={`flex min-h-11 cursor-pointer items-center gap-3 border px-3 text-sm ${
                showRoutes ? "border-line-strong bg-canopy text-snow" : "border-line text-stone"
              }`}
            >
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-ember)]"
                checked={showRoutes}
                onChange={() => setShowRoutes((v) => !v)}
              />
              <span aria-hidden="true" className="inline-block h-[3px] w-[22px] bg-ember" />
              <span>
                {t("routes")}
                {zoom < config.routesMinZoom && (
                  <span className="block text-xs text-stone">{t("routesHint")}</span>
                )}
              </span>
            </label>
          </fieldset>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 border border-line-strong px-4 text-sm text-mist hover:text-snow"
              onClick={() => setCategories(new Set(placeCategories))}
            >
              {t("showAll")}
            </button>
            {!isDefault && (
              <button
                type="button"
                className="min-h-11 border border-line-strong px-4 text-sm text-mist hover:text-snow"
                onClick={() => {
                  setCategories(new Set(config.defaultCategories));
                  setShowRoutes(true);
                }}
              >
                {t("reset")}
              </button>
            )}
          </div>

          {zoom < config.clusterMaxZoom && <p className="text-xs leading-relaxed text-stone">{t("zoomHint")}</p>}
        </div>
      </aside>

      <div className="relative order-1 min-h-0 flex-1 md:order-2">
        <div ref={containerRef} className="h-full w-full" role="region" aria-label={t("mapLabel")} />
        {status !== "ready" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-night/70">
            <p role="status" className="border border-line bg-forest px-4 py-3 text-sm text-mist">
              {status === "error" ? t("loadError") : t("loading")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
