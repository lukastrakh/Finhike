/**
 * Browser-side MapLibre setup shared by the full map (/kartta) and the
 * place page mini map: dark MML style, category icons, place and route
 * vector tile sources and their layers.
 */
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from "maplibre-gl";

import type { AppConfig } from "@/config/app-config";
import { placeCategories, type PlaceCategory } from "@/config/place-types";
import { categoryBadgeSvg, clusterBadgeSvg, mapColors } from "@/lib/map/category-icons";
import { ORIGIN_PLACEHOLDER } from "@/config/map-style";

export type MapClientConfig = AppConfig["map"];

export const PLACES_SOURCE = "places";
export const ROUTES_SOURCE = "routes";
export const LAYER_ROUTES = "routes-line";
export const LAYER_CLUSTERS = "places-clusters";
export const LAYER_POINTS = "places-points";
export const LAYER_SELECTED = "places-selected";

/** Label font available in the MML glyph set. */
const LABEL_FONT = ["Liberation Sans NLSFI"];
const LABEL_FONT_BOLD = ["Liberation Sans NLSFI Bold"];
/** Icons are drawn at this device pixel ratio for sharp edges. */
const ICON_PIXEL_RATIO = 2;

/**
 * Loads MapLibre and points it at the worker copied to public/ on install
 * (scripts/copy-maplibre-worker.mjs); the bundler does not emit it.
 */
export async function loadMapLibre(): Promise<typeof import("maplibre-gl")> {
  const maplibre = await import("maplibre-gl");
  maplibre.setWorkerUrl(`${window.location.origin}/maplibre/maplibre-gl-worker-${maplibre.getVersion()}.mjs`);
  return maplibre;
}

export async function loadDarkStyle(): Promise<StyleSpecification> {
  const res = await fetch("/api/map/style");
  if (!res.ok) throw new Error(`style ${res.status}`);
  const text = await res.text();
  return JSON.parse(text.replaceAll(ORIGIN_PLACEHOLDER, window.location.origin)) as StyleSpecification;
}

export function placesTileUrl(categories: Iterable<PlaceCategory>): string {
  const selected = new Set(categories);
  // Fixed order so equal selections share CDN cache entries.
  const c = placeCategories.filter((cat) => selected.has(cat)).join(",");
  return `${window.location.origin}/api/map/places/{z}/{x}/{y}?c=${c}`;
}

function svgToImage(svg: string): Promise<HTMLImageElement> {
  const scaled = svg.replace(
    /width="(\d+)" height="(\d+)"/,
    (_, w: string, h: string) => `width="${Number(w) * ICON_PIXEL_RATIO}" height="${Number(h) * ICON_PIXEL_RATIO}"`,
  );
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(scaled)}`;
  });
}

export async function addIcons(map: MapLibreMap): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const cat of placeCategories) {
    const variants: [string, string][] = [
      [`place-${cat}`, categoryBadgeSvg(cat)],
      [`place-${cat}-selected`, categoryBadgeSvg(cat, true)],
      [`cluster-${cat}`, clusterBadgeSvg(cat)],
    ];
    for (const [name, svg] of variants) {
      jobs.push(
        svgToImage(svg).then((img) => {
          if (!map.hasImage(name)) map.addImage(name, img, { pixelRatio: ICON_PIXEL_RATIO });
        }),
      );
    }
  }
  await Promise.all(jobs);
}

const isCluster: ExpressionSpecification = [">", ["get", "count"], 1];
const isPoint: ExpressionSpecification = ["==", ["get", "count"], 1];

export function selectedFilter(id: string | null): FilterSpecification {
  return ["all", isPoint, ["==", ["get", "id"], id ?? ""]];
}

export function addDataLayers(
  map: MapLibreMap,
  config: MapClientConfig,
  categories: Iterable<PlaceCategory>,
  opts: { showRoutes: boolean; labelsFromZoom: number },
): void {
  const origin = window.location.origin;

  map.addSource(ROUTES_SOURCE, {
    type: "vector",
    tiles: [`${origin}/api/map/routes/{z}/{x}/{y}`],
    minzoom: config.routesMinZoom,
    maxzoom: config.dataTileMaxZoom,
  });
  map.addSource(PLACES_SOURCE, {
    type: "vector",
    tiles: [placesTileUrl(categories)],
    minzoom: 0,
    maxzoom: config.dataTileMaxZoom,
  });

  map.addLayer({
    id: LAYER_ROUTES,
    type: "line",
    source: ROUTES_SOURCE,
    "source-layer": "routes",
    minzoom: config.routesMinZoom,
    layout: { "line-join": "round", "line-cap": "round", visibility: opts.showRoutes ? "visible" : "none" },
    paint: {
      "line-color": mapColors.ember,
      "line-opacity": 0.85,
      "line-width": ["interpolate", ["linear"], ["zoom"], config.routesMinZoom, 1.2, 14, 2.6],
    },
  });

  const countText: ExpressionSpecification = ["to-string", ["get", "count"]];
  map.addLayer({
    id: LAYER_CLUSTERS,
    type: "symbol",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: isCluster,
    layout: {
      "icon-image": ["concat", "cluster-", ["get", "category"]],
      "icon-allow-overlap": true,
      "text-field": countText,
      "text-font": LABEL_FONT_BOLD,
      "text-size": 13,
      "text-allow-overlap": true,
      "text-offset": [0.15, 0.1],
    },
    paint: { "text-color": mapColors.snow },
  });

  const pointIconSize: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 6, 0.7, 12, 0.85, 15, 1];
  const pointLayout = { "icon-allow-overlap": true, "icon-size": pointIconSize };

  map.addLayer({
    id: LAYER_POINTS,
    type: "symbol",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: isPoint,
    layout: {
      ...pointLayout,
      "icon-image": ["concat", "place-", ["get", "category"]],
      "text-field": ["step", ["zoom"], "", opts.labelsFromZoom, ["coalesce", ["get", "name"], ""]],
      "text-font": LABEL_FONT,
      "text-size": 12,
      "text-anchor": "top",
      "text-offset": [0, 1.3],
      "text-optional": true,
      "text-max-width": 10,
    },
    paint: {
      "text-color": mapColors.mist,
      "text-halo-color": mapColors.night,
      "text-halo-width": 1.5,
    },
  });

  map.addLayer({
    id: LAYER_SELECTED,
    type: "symbol",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: selectedFilter(null),
    layout: {
      ...pointLayout,
      "icon-image": ["concat", "place-", ["get", "category"], "-selected"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 6, 0.9, 12, 1.05, 15, 1.2],
    },
  });
}

/** Compact attribution starts expanded; start collapsed so it does not cover the map on phones. */
export function collapseAttribution(map: MapLibreMap): void {
  map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
}

/** MapLibre's built-in UI strings in Finnish (messages: map.ui). */
export function mapLocale(t: (key: string) => string): Record<string, string> {
  return {
    "AttributionControl.ToggleAttribution": t("ui.toggleAttribution"),
    "CooperativeGesturesHandler.MacHelpText": t("ui.macHelpText"),
    "CooperativeGesturesHandler.WindowsHelpText": t("ui.windowsHelpText"),
    "CooperativeGesturesHandler.MobileHelpText": t("ui.mobileHelpText"),
    "GeolocateControl.FindMyLocation": t("ui.findMyLocation"),
    "GeolocateControl.LocationNotAvailable": t("ui.locationNotAvailable"),
    "NavigationControl.ZoomIn": t("ui.zoomIn"),
    "NavigationControl.ZoomOut": t("ui.zoomOut"),
    "NavigationControl.ResetBearing": t("ui.resetBearing"),
    "Map.Title": t("ui.mapTitle"),
  };
}

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === "string" && (placeCategories as readonly string[]).includes(value);
}
