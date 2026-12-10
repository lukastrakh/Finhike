"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap, MapGeoJSONFeature, VectorTileSource } from "maplibre-gl";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { CategoryIcon } from "@/components/category-icon";
import { overnightCategories, placeCategories, type PlaceCategory } from "@/config/place-types";
import { planPath } from "@/config/site";
import type { AreaPlace, AreaPlaces, PlaceCard } from "@/lib/map/area";
import {
  addDataLayers,
  addFocusLayers,
  addIcons,
  collapseAttribution,
  isPlaceCategory,
  LAYER_CLUSTERS,
  LAYER_ROUTE_LABELS,
  LAYER_ROUTES,
  loadMapStyle,
  loadMapLibre,
  mapLocale,
  PLACES_SOURCE,
  placesTileUrl,
  POINT_LAYERS,
  setFocusPlaces,
  type MapClientConfig,
} from "@/lib/map/setup";
import { toSearchParams } from "@/lib/search/filters";

type Selected = { id: string; category: PlaceCategory; name: string | null; lon: number; lat: number };
/** Place found with the place search (the map flies there). */
type Area = { label: string; lon: number; lat: number };
type ListState =
  | { status: "zoomIn" }
  | { status: "loading"; data: AreaPlaces | null }
  | { status: "ready"; data: AreaPlaces }
  | { status: "error" };
type Snap = "collapsed" | "peek" | "half" | "full";

/** /suunnittele with the place filled in (its results open at once). */
function planHref(place: string | null, lon: number, lat: number) {
  return `${planPath}?${toSearchParams({ place: place ?? undefined, lat, lon })}`;
}

const STORAGE_KEY = "finhike.map.layers.v3";

/** Layer buttons on the map; "Lisää" has every category on its own. */
const layerGroups: { key: "overnight" | "campfire" | "services"; items: PlaceCategory[] }[] = [
  { key: "overnight", items: [...overnightCategories] },
  { key: "campfire", items: ["day_shelter", "campfire"] },
  { key: "services", items: ["parking", "toilet", "water"] },
];

type StoredLayers = { categories: PlaceCategory[]; routes: boolean };

function readStored(): StoredLayers | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLayers>;
    if (!Array.isArray(parsed.categories)) return null;
    return { categories: parsed.categories.filter(isPlaceCategory), routes: parsed.routes !== false };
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

/** Below the md breakpoint the panel is a bottom sheet over the map. */
const PHONE_QUERY = "(max-width: 767px)";

/** Mobile sheet heights: peek shows the handle and the search. */
const PEEK_PX = 136;
/** Collapsed: only the handle and a one-line title stay, the map is almost full screen. */
const COLLAPSED_PX = 56;
const sheetHeight = (snap: Snap, containerH: number) =>
  snap === "collapsed" ? COLLAPSED_PX : snap === "peek" ? PEEK_PX : snap === "half" ? Math.round(containerH * 0.5) : containerH - 56;

/**
 * /kartta: dark map with layer buttons; light side panel (a bottom sheet on
 * phones) with a place search, the places of the visible area and
 * the card of the chosen place (decision 9.12.2026).
 */
export function MapExplorer({ config }: { config: MapClientConfig }) {
  const t = useTranslations("map");
  const tc = useTranslations("categories");
  const format = useFormatter();

  const rootRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [categories, setCategories] = useState<Set<PlaceCategory>>(() => new Set(config.defaultCategories));
  const [showRoutes, setShowRoutes] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [card, setCard] = useState<PlaceCard | null>(null);
  const [hovered, setHovered] = useState<AreaPlace | null>(null);
  const [zoom, setZoom] = useState(config.minZoom);
  const [list, setList] = useState<ListState>({ status: "zoomIn" });
  const [area, setArea] = useState<Area | null>(null);
  const [placeDraft, setPlaceDraft] = useState("");
  const [placeState, setPlaceState] = useState<"idle" | "busy" | "notFound" | "error">("idle");
  const [snap, setSnap] = useState<Snap>("peek");
  const [dragH, setDragH] = useState<number | null>(null);
  const [rootH, setRootH] = useState(0);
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

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setRootH(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Latest layer choice for the map's load handler (created once, below).
  const stateRef = useRef({ categories, showRoutes });
  useEffect(() => {
    stateRef.current = { categories, showRoutes };
  }, [categories, showRoutes]);

  const listAbortRef = useRef<AbortController | null>(null);
  const loadList = useCallback(
    async (map: MapLibreMap) => {
      listAbortRef.current?.abort();
      if (map.getZoom() < config.listMinZoom) {
        setList({ status: "zoomIn" });
        return;
      }
      const b = map.getBounds();
      const [bw, bs, be, bn] = config.maxBounds;
      const [west, south] = [Math.max(b.getWest(), bw), Math.max(b.getSouth(), bs)];
      const [east, north] = [Math.min(b.getEast(), be), Math.min(b.getNorth(), bn)];
      // The map can be panned past the data limit: nothing to list there.
      if (west >= east || south >= north) {
        setList({ status: "ready", data: { total: 0, items: [] } });
        return;
      }
      const box = [west, south, east, north].map((v) => v.toFixed(4));
      // Count what the map shows: chosen layers that are visible at this zoom.
      const shown = placeCategories.filter(
        (c) =>
          stateRef.current.categories.has(c) &&
          map.getZoom() >= (overnightCategories.includes(c) ? config.overnightMinZoom : config.otherMinZoom),
      );
      const controller = new AbortController();
      listAbortRef.current = controller;
      setList((prev) => ({ status: "loading", data: prev.status === "ready" ? prev.data : null }));
      try {
        const res = await fetch(`/api/kartta/alue?b=${box.join(",")}&c=${shown.join(",")}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        setList({ status: "ready", data: (await res.json()) as AreaPlaces });
      } catch (err) {
        if ((err as Error).name !== "AbortError") setList({ status: "error" });
      }
    },
    [config.listMinZoom, config.maxBounds, config.overnightMinZoom, config.otherMinZoom],
  );

  const select = useCallback((place: Selected | null) => {
    setSelected(place);
    setCard(null);
    // The card (or the list again) starts from the top of the panel.
    panelScrollRef.current?.scrollTo({ top: 0 });
    if (place) setSnap((s) => (s === "peek" ? "half" : s));
  }, []);

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let listTimer: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      try {
        const [{ Map, NavigationControl, GeolocateControl, AttributionControl, ScaleControl }, style] =
          await Promise.all([loadMapLibre(), loadMapStyle()]);
        if (cancelled || !containerRef.current) return;

        // A remount (Fast Refresh, StrictMode) creates a new map while status may still
        // be "ready" from the old one: effects must wait for this map's layers.
        setStatus("loading");
        map = new Map({
          container: containerRef.current,
          style,
          // First view: all of Finland above the phone sheet. A position in the URL hash wins.
          bounds: config.finlandBounds,
          fitBoundsOptions: {
            padding: {
              ...config.initialFitPaddingPx,
              bottom:
                config.initialFitPaddingPx.bottom + (window.matchMedia(PHONE_QUERY).matches ? PEEK_PX : 0),
            },
          },
          minZoom: config.minZoom,
          maxZoom: config.maxZoom,
          maxBounds: config.panBounds,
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
          addDataLayers(map, config, cats, { showRoutes: routes });
          addFocusLayers(map);
          setZoom(map.getZoom());
          setStatus("ready");
        });
        map.on("moveend", () => {
          if (!map) return;
          setZoom(map.getZoom());
          clearTimeout(listTimer);
          const m = map;
          listTimer = setTimeout(() => void loadList(m), config.listDebounceMs);
        });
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
          const point = featureAt(POINT_LAYERS, e.point);
          const props = point?.properties;
          if (props && typeof props.id === "string" && isPlaceCategory(props.category) && point?.geometry.type === "Point") {
            const [lon, lat] = point.geometry.coordinates as [number, number];
            select({ id: props.id, category: props.category, name: typeof props.name === "string" ? props.name : null, lon, lat });
            return;
          }
          select(null);
        });

        for (const layer of [LAYER_CLUSTERS, ...POINT_LAYERS]) {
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
      clearTimeout(listTimer);
      listAbortRef.current?.abort();
      map?.remove();
      mapRef.current = null;
    };
    // The map is created once; config and translations are stable for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Category toggles → new tile URL (tiles are filtered and clustered server-side).
  useEffect(() => {
    if (status !== "ready") return;
    mapRef.current?.getSource<VectorTileSource>(PLACES_SOURCE)?.setTiles([placesTileUrl(categories)]);
    if (restoredRef.current) writeStored({ categories: [...categories], routes: showRoutes });
  }, [categories, showRoutes, status]);

  // The list follows the chosen layers (also its first load).
  useEffect(() => {
    if (status === "ready" && mapRef.current) void loadList(mapRef.current);
  }, [categories, status, loadList]);

  useEffect(() => {
    if (status !== "ready") return;
    const map = mapRef.current;
    for (const layer of [LAYER_ROUTES, LAYER_ROUTE_LABELS]) {
      if (map?.getLayer(layer)) map.setLayoutProperty(layer, "visibility", showRoutes ? "visible" : "none");
    }
  }, [showRoutes, status]);

  useEffect(() => {
    if (status !== "ready" || !mapRef.current) return;
    setFocusPlaces(mapRef.current, selected, hovered && hovered.id !== selected?.id ? hovered : null);
  }, [selected, hovered, status]);

  // Card details (type, route, parking, source) for the chosen place.
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    fetch(`/api/kartta/kohde/${selected.id}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PlaceCard>) : null))
      .then((data) => data && setCard(data))
      .catch(() => {});
    return () => controller.abort();
  }, [selected]);

  const flyTo = (lon: number, lat: number, z: number) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mapRef.current?.flyTo({ center: [lon, lat], zoom: z, duration: reduce ? 0 : undefined });
  };

  const searchPlace = async () => {
    const q = placeDraft.trim();
    if (!q) return;
    setPlaceState("busy");
    try {
      const res = await fetch(`/api/haku/paikka?q=${encodeURIComponent(q)}`);
      if (res.status === 404) return setPlaceState("notFound");
      if (!res.ok) return setPlaceState("error");
      const p = (await res.json()) as Area;
      setPlaceState("idle");
      setArea({ label: p.label, lon: p.lon, lat: p.lat });
      select(null);
      flyTo(p.lon, p.lat, config.searchedPlaceZoom);
    } catch {
      setPlaceState("error");
    }
  };

  const toggleGroup = (items: PlaceCategory[]) => {
    setCategories((prev) => {
      const next = new Set(prev);
      const allOn = items.every((c) => next.has(c));
      for (const c of items) {
        if (allOn) next.delete(c);
        else next.add(c);
      }
      return next;
    });
  };

  const placeTitle = (p: { category: PlaceCategory; name: string | null }, municipality: string | null | undefined) =>
    p.name ?? (municipality ? t("unnamedNear", { category: tc(p.category), place: municipality }) : tc(p.category));

  const distance = (m: number) =>
    m < 1000
      ? t("meters", { distance: Math.max(10, Math.round(m / 10) * 10) })
      : t("kilometers", { distance: format.number(m / 1000, { maximumFractionDigits: m < 10000 ? 1 : 0 }) });

  // Mobile sheet drag: follows the pointer, snaps to the nearest height on release; a tap steps through the heights.
  const dragRef = useRef<{ startY: number; startH: number; moved: boolean } | null>(null);
  const currentSheetH = dragH ?? sheetHeight(snap, rootH);
  const sheetCollapsed = currentSheetH <= COLLAPSED_PX;
  const onHandleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragRef.current = { startY: e.clientY, startH: currentSheetH, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dy = d.startY - e.clientY;
    if (Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setDragH(Math.min(Math.max(d.startH + dy, COLLAPSED_PX), sheetHeight("full", rootH)));
  };
  const onHandleUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) {
      setSnap((s) => (s === "collapsed" ? "peek" : s === "peek" ? "half" : s === "half" ? "full" : "peek"));
      return;
    }
    const h = dragH ?? d.startH;
    const snaps: Snap[] = ["collapsed", "peek", "half", "full"];
    setSnap(snaps.reduce((a, b) => (Math.abs(sheetHeight(a, rootH) - h) <= Math.abs(sheetHeight(b, rootH) - h) ? a : b)));
    setDragH(null);
  };

  // Only where overnight places already show: farther out the map has no places at all.
  const showOtherZoomHint =
    zoom >= config.overnightMinZoom &&
    zoom < config.otherMinZoom &&
    [...categories].some((c) => !overnightCategories.includes(c));
  const groupState = (items: PlaceCategory[]) => {
    const on = items.filter((c) => categories.has(c)).length;
    return on === 0 ? false : on === items.length ? true : ("mixed" as const);
  };

  // Filled only when the whole group is on the map; a partly shown group has a dashed edge.
  const chip = (pressed: boolean | "mixed") =>
    `inline-flex min-h-10 shrink-0 items-center gap-1 border px-2 text-sm font-medium transition-colors md:gap-2 md:px-3.5 ${
      pressed === true
        ? "border-snow bg-snow text-night"
        : pressed === "mixed"
          ? "border-dashed border-snow bg-night/90 text-snow"
          : "border-line-strong bg-night/90 text-snow hover:border-snow"
    }`;

  const selectedTitle = selected ? placeTitle(selected, card?.municipality) : null;

  return (
    <div ref={rootRef} className="relative flex h-full min-h-0 flex-col md:flex-row">
      {/* Light side panel (desktop) / bottom sheet (phone) */}
      <aside
        aria-label={t("panelLabel")}
        style={{ ["--sheet-h" as string]: `${currentSheetH}px` }}
        data-testid="map-sheet"
        data-sheet-snap={snap}
        className={`theme-light absolute inset-x-0 bottom-0 z-20 flex h-[var(--sheet-h)] flex-col bg-night text-snow shadow-[0_-8px_24px_rgb(0_0_0/0.35)] md:static md:z-auto md:h-auto md:w-[400px] md:shrink-0 md:shadow-none max-md:overflow-hidden ${
          dragH === null ? "transition-[height] duration-200 motion-reduce:transition-none" : ""
        }`}
      >
        <button
          type="button"
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          aria-label={snap === "full" ? t("sheetCollapse") : t("sheetExpand")}
          data-testid="map-sheet-handle"
          className={`flex w-full shrink-0 touch-none flex-col items-center justify-center md:hidden ${
            sheetCollapsed ? "h-14 gap-1" : "h-7"
          }`}
        >
          <span aria-hidden="true" className="h-1 w-10 bg-line-strong" />
          {sheetCollapsed && <span className="text-sm font-semibold text-snow">{t("sheetCollapsedTitle")}</span>}
        </button>

        <div inert={sheetCollapsed} className="px-5 pb-3 md:pt-6">
          <h1 className="sr-only font-heading text-xl font-extrabold uppercase tracking-wide md:not-sr-only md:mb-4">
            {t("title")}
          </h1>
          {/* Place search: geocoded, the map moves there (no trip search on this page). */}
          <form
            role="search"
            aria-label={t("placeSearchLabel")}
            onSubmit={(e) => {
              e.preventDefault();
              void searchPlace();
            }}
          >
            <label htmlFor="map-place" className="sr-only">
              {t("placeSearchLabel")}
            </label>
            <div className="flex border border-line-strong bg-canopy focus-within:border-snow">
              <input
                id="map-place"
                type="search"
                value={placeDraft}
                onChange={(e) => {
                  setPlaceDraft(e.target.value);
                  if (placeState !== "busy") setPlaceState("idle");
                }}
                placeholder={t("placeSearchPlaceholder")}
                maxLength={config.placeSearchMaxChars}
                className="min-h-12 min-w-0 flex-1 bg-transparent px-4 text-base text-snow placeholder:text-stone focus:outline-none md:text-sm"
              />
              <button
                type="submit"
                aria-busy={placeState === "busy"}
                className="min-h-12 shrink-0 bg-ember px-5 text-sm font-semibold text-ink hover:bg-snow hover:text-night"
              >
                {t("placeSearchSubmit")}
              </button>
            </div>
            {(placeState === "notFound" || placeState === "error") && (
              <p role="status" className="mt-2 text-sm text-accent">
                {placeState === "notFound" ? t("placeNotFound", { place: placeDraft.trim() }) : t("placeError")}
              </p>
            )}
          </form>
        </div>

        <div ref={panelScrollRef} inert={sheetCollapsed} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
          {selected ? (
            <section aria-labelledby="place-card-title" className="bg-forest p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 id="place-card-title" className="font-heading text-2xl font-extrabold leading-tight [overflow-wrap:anywhere]">
                  {selectedTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => select(null)}
                  className="-mt-2 -mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center text-2xl text-mist hover:text-snow"
                  aria-label={t("closeSelection")}
                >
                  ×
                </button>
              </div>
              <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                <dt className="text-stone">{t("cardType")}</dt>
                <dd className="flex items-center gap-2">
                  <CategoryIcon category={selected.category} size={20} />
                  {tc(selected.category)}
                </dd>
                <dt className="text-stone">{t("cardRoute")}</dt>
                <dd>{card ? (card.route ? (card.route.name ?? t("cardRouteUnnamed")) : t("cardRouteNone")) : "…"}</dd>
                <dt className="text-stone">{t("cardParking")}</dt>
                <dd>
                  {card
                    ? card.parking_m !== null
                      ? t("cardParkingDistance", { distance: distance(card.parking_m) })
                      : t("cardParkingNone")
                    : "…"}
                </dd>
                <dt className="text-stone">{t("cardSource")}</dt>
                <dd>{card ? (card.source === "lipas" ? t("sourceLipas") : t("sourceOsm")) : "…"}</dd>
              </dl>
              <div className="mt-5 flex flex-col gap-2">
                <Link
                  href={planHref(selectedTitle, selected.lon, selected.lat)}
                  className="inline-flex min-h-12 items-center justify-center bg-ember px-5 text-sm font-semibold text-ink hover:bg-snow hover:text-night"
                >
                  {t("planToHere")}
                </Link>
                <Link
                  href={`/kohteet/${selected.id}`}
                  className="inline-flex min-h-12 items-center justify-center border border-line-strong px-5 text-sm font-medium text-snow hover:border-snow"
                >
                  {t("openPlace")}
                </Link>
              </div>
            </section>
          ) : (
            <>
              {area && (
                <section aria-label={t("searchedPlace")} className="mb-5 bg-forest p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-heading text-base font-bold leading-tight">{area.label}</h2>
                    <button
                      type="button"
                      onClick={() => setArea(null)}
                      className="-mt-2 -mr-2 flex min-h-11 min-w-11 items-center justify-center text-xl text-mist hover:text-snow"
                      aria-label={t("closeSelection")}
                    >
                      ×
                    </button>
                  </div>
                  <Link
                    href={planHref(area.label, area.lon, area.lat)}
                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center bg-ember px-5 text-sm font-semibold text-ink hover:bg-snow hover:text-night"
                  >
                    {t("planHere")}
                  </Link>
                </section>
              )}

              <section aria-labelledby="area-list-title" aria-busy={list.status === "loading"}>
                {list.status === "zoomIn" ? (
                  <>
                    <h2 id="area-list-title" className="text-base font-semibold">
                      {t("listZoomIn")}
                    </h2>
                    <p className="mt-4 label-sm text-stone">{t("listParks")}</p>
                    <ul className="mt-2 flex flex-col">
                      {config.suggestedParks.map((p) => (
                        <li key={p.name} className="border-b border-line">
                          <button
                            type="button"
                            onClick={() => flyTo(p.lon, p.lat, config.searchedPlaceZoom)}
                            className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-accent hover:underline"
                          >
                            {p.name}
                            <span aria-hidden="true">→</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : list.status === "error" ? (
                  <>
                    <h2 id="area-list-title" className="text-base font-semibold">
                      {t("listTitleUnknown")}
                    </h2>
                    <p role="status" className="mt-2 text-sm text-mist">
                      {t("listError")}
                    </p>
                  </>
                ) : (
                  <AreaList
                    data={list.data}
                    title={(n) => t("listTitle", { count: n })}
                    loadingText={t("listLoading")}
                    emptyText={t("listEmpty")}
                    moreText={(shown) => t("listNearest", { count: shown })}
                    placeTitle={placeTitle}
                    meta={(p) =>
                      p.name
                        ? [tc(p.category), p.municipality, t("fromCenter", { distance: distance(p.distance_m) })]
                            .filter(Boolean)
                            .join(" · ")
                        : t("fromCenter", { distance: distance(p.distance_m) })
                    }
                    onHover={setHovered}
                    onSelect={(p) => {
                      setHovered(null);
                      select({ id: p.id, category: p.category, name: p.name, lon: p.lon, lat: p.lat });
                    }}
                  />
                )}
                {showOtherZoomHint && (
                  <p className="mt-4 text-xs leading-relaxed text-stone">{t("otherZoomHint")}</p>
                )}
              </section>
            </>
          )}
        </div>
      </aside>

      <div
        className="map-above-sheet relative min-h-0 flex-1 md:order-2"
        style={{ ["--map-controls-bottom" as string]: `${Math.min(currentSheetH, PEEK_PX)}px` }}
      >
        <div ref={containerRef} className="h-full w-full" role="region" aria-label={t("mapLabel")} />

        {/* Visible even when the phone sheet covers the panel hint. */}
        {showOtherZoomHint && (
          <p
            role="status"
            data-testid="map-other-zoom-hint"
            className="theme-dark pointer-events-none absolute top-[4.5rem] right-14 left-3 z-10 w-fit max-w-full bg-night/90 px-3 py-2 text-sm text-snow"
          >
            {t("otherZoomHint")}
          </p>
        )}

        {/* Layer buttons left of the zoom buttons: the layers scroll sideways, "Lisää" stays in view. */}
        {/* Dark-theme colours for the buttons, but no theme background over the map. */}
        {/* The open menu goes above the phone sheet. */}
        <div
          className={`theme-dark absolute top-3 right-14 left-3 ${moreOpen ? "z-30" : "z-10"}`}
          style={{ backgroundColor: "transparent" }}
        >
          <div role="group" aria-label={t("layers")} className="flex items-start gap-1.5 md:gap-2">
            <div className="flex min-w-0 gap-1.5 overflow-x-auto md:gap-2 overscroll-x-contain pb-1 [scrollbar-width:none]">
              {layerGroups.map((g) => {
                const pressed = groupState(g.items);
                return (
                  <button key={g.key} type="button" aria-pressed={pressed} onClick={() => toggleGroup(g.items)} className={chip(pressed)}>
                    {t(`layerGroups.${g.key}`)}
                  </button>
                );
              })}
              <button type="button" aria-pressed={showRoutes} onClick={() => setShowRoutes((v) => !v)} className={chip(showRoutes)}>
                <span aria-hidden="true" className="inline-block h-[3px] w-4 bg-ember" />
                {t("layerGroups.routes")}
              </button>
            </div>
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="map-more-layers"
              onClick={() => setMoreOpen((v) => !v)}
              className={chip(false)}
            >
              {t("layerGroups.more")}
              <span aria-hidden="true" className="text-xs">
                {moreOpen ? "▲" : "▼"}
              </span>
            </button>
          </div>
          {moreOpen && (
            <div
              id="map-more-layers"
              className="theme-light mt-2 max-h-[calc(100dvh-var(--header-h)-var(--bottom-nav-h)-5rem)] w-72 max-w-full overflow-y-auto bg-forest p-3 text-snow shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
            >
              <fieldset>
                <legend className="label-sm mb-1 px-1 text-stone">{t("moreTitle")}</legend>
                <ul className="flex flex-col">
                  {placeCategories.map((cat) => (
                    <li key={cat}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--color-ember)]"
                          checked={categories.has(cat)}
                          onChange={() => toggleGroup([cat])}
                        />
                        <CategoryIcon category={cat} size={20} />
                        {tc(cat)}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="mt-2 min-h-11 w-full border border-line-strong text-sm font-medium hover:border-snow"
              >
                {t("moreClose")}
              </button>
            </div>
          )}
        </div>

        {status !== "ready" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-night/70">
            <p role="status" className="bg-night/60 px-4 py-3 text-sm text-mist">
              {status === "error" ? t("loadError") : t("loading")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function AreaList({
  data,
  title,
  loadingText,
  emptyText,
  moreText,
  placeTitle,
  meta,
  onHover,
  onSelect,
}: {
  data: AreaPlaces | null;
  title: (n: number) => string;
  loadingText: string;
  emptyText: string;
  moreText: (shown: number) => string;
  placeTitle: (p: AreaPlace, municipality: string | null) => string;
  meta: (p: AreaPlace) => string;
  onHover: (p: AreaPlace | null) => void;
  onSelect: (p: AreaPlace) => void;
}) {
  if (!data) {
    return (
      <h2 id="area-list-title" role="status" className="text-base font-semibold text-mist">
        {loadingText}
      </h2>
    );
  }
  return (
    <>
      <h2 id="area-list-title" className="text-base font-semibold">
        {title(data.total)}
      </h2>
      {data.total > data.items.length && <p className="mt-1 text-xs text-stone">{moreText(data.items.length)}</p>}
      {data.items.length === 0 ? (
        <p className="mt-3 text-sm text-mist">{emptyText}</p>
      ) : (
        <ul className="mt-3 flex flex-col" onMouseLeave={() => onHover(null)}>
          {data.items.map((p) => (
            <li key={p.id} className="border-b border-line">
              <button
                type="button"
                onMouseEnter={() => onHover(p)}
                onFocus={() => onHover(p)}
                onBlur={() => onHover(null)}
                onClick={() => onSelect(p)}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-forest focus-visible:bg-forest"
              >
                <CategoryIcon category={p.category} size={28} className="shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold [overflow-wrap:anywhere]">
                    {placeTitle(p, p.municipality)}
                  </span>
                  <span className="block text-xs text-mist">{meta(p)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
