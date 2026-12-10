/**
 * Browser-side MapLibre setup shared by every map with places (/kartta, the
 * home map, place and route pages): dark MML style, category icons, place,
 * route and national park tile sources and their layers (decision 9.12.2026:
 * small zooms show only routes and parks, places from overnightMinZoom,
 * round clusters only where places are dense, ember only for routes and the
 * selected place).
 */
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  StyleSpecification,
} from "maplibre-gl";

import type { AppConfig } from "@/config/app-config";
import { overnightCategories, placeCategories, type PlaceCategory } from "@/config/place-types";
import { categoryBadgeSvg, mapColors } from "@/lib/map/category-icons";
import { ORIGIN_PLACEHOLDER } from "@/config/map-style";

export type MapClientConfig = AppConfig["map"];

export const PLACES_SOURCE = "places";
export const ROUTES_SOURCE = "routes";
export const LAYER_ROUTES = "routes-line";
export const LAYER_ROUTE_LABELS = "routes-label";
export const LAYER_CLUSTERS = "places-clusters";
export const LAYER_POINTS = "places-points";
export const LAYER_POINTS_OTHER = "places-points-other";
/** Single places (overnight and other), for clicks. */
export const POINT_LAYERS = [LAYER_POINTS, LAYER_POINTS_OTHER];
export const LAYER_SELECTED = "places-selected";
export const PARKS_SOURCE = "parks";
export const FOCUS_SOURCE = "focus";
export const LAYER_FOCUS = "focus-place";
export const LAYER_HOVER = "focus-hover";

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

/** Background map style (MML recoloured dark, also on the light pages). */
export async function loadMapStyle(): Promise<StyleSpecification> {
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

/** First symbol layer of the background style: area layers go below its labels. */
function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === "symbol")?.id;
}

export function addDataLayers(
  map: MapLibreMap,
  config: MapClientConfig,
  categories: Iterable<PlaceCategory>,
  opts: { showRoutes: boolean },
): void {
  const origin = window.location.origin;
  const beforeLabels = firstSymbolLayer(map);

  map.addSource(PARKS_SOURCE, {
    type: "vector",
    tiles: [`${origin}/api/map/parks/{z}/{x}/{y}`],
    minzoom: config.parksMinZoom,
    maxzoom: config.dataTileMaxZoom,
  });
  map.addSource(ROUTES_SOURCE, {
    type: "vector",
    tiles: [`${origin}/api/map/routes/{z}/{x}/{y}`],
    minzoom: config.routesMinZoom,
    maxzoom: config.dataTileMaxZoom,
  });
  map.addSource(PLACES_SOURCE, {
    type: "vector",
    tiles: [placesTileUrl(categories)],
    minzoom: Math.min(config.overnightMinZoom, config.otherMinZoom),
    maxzoom: config.dataTileMaxZoom,
  });

  // National parks: a faint green area and outline under the map labels.
  map.addLayer(
    {
      id: "parks-fill",
      type: "fill",
      source: PARKS_SOURCE,
      "source-layer": "parks",
      paint: { "fill-color": mapColors.park, "fill-opacity": 0.09 },
    },
    beforeLabels,
  );
  map.addLayer(
    {
      id: "parks-line",
      type: "line",
      source: PARKS_SOURCE,
      "source-layer": "parks",
      paint: { "line-color": mapColors.park, "line-opacity": 0.35, "line-width": 1 },
    },
    beforeLabels,
  );

  map.addLayer({
    id: LAYER_ROUTES,
    type: "line",
    source: ROUTES_SOURCE,
    "source-layer": "routes",
    minzoom: config.routesMinZoom,
    layout: { "line-join": "round", "line-cap": "round", visibility: opts.showRoutes ? "visible" : "none" },
    paint: {
      "line-color": mapColors.ember,
      "line-opacity": ["interpolate", ["linear"], ["zoom"], config.routesMinZoom, 0.7, 10, 0.9],
      "line-width": ["interpolate", ["linear"], ["zoom"], config.routesMinZoom, 0.8, 8, 1.6, 12, 3, 15, 4.5],
    },
  });

  // Route names (Lipas or OSM) along the line when zoomed in.
  map.addLayer({
    id: LAYER_ROUTE_LABELS,
    type: "symbol",
    source: ROUTES_SOURCE,
    "source-layer": "routes",
    minzoom: config.routeLabelsMinZoom,
    filter: ["has", "name"],
    layout: {
      visibility: opts.showRoutes ? "visible" : "none",
      "symbol-placement": "line",
      "text-field": ["get", "name"],
      "text-font": LABEL_FONT,
      "text-size": 11,
      "text-offset": [0, 0.9],
      "symbol-spacing": 400,
    },
    paint: { "text-color": mapColors.ember, "text-halo-color": mapColors.night, "text-halo-width": 1.5 },
  });

  map.addLayer({
    id: "park-labels",
    type: "symbol",
    source: PARKS_SOURCE,
    "source-layer": "park_labels",
    minzoom: config.parkLabelsMinZoom,
    layout: {
      "text-padding": config.parkLabelPaddingPx,
      "text-field": ["get", "name"],
      "text-font": LABEL_FONT,
      "text-size": ["interpolate", ["linear"], ["zoom"], 5, 11, 10, 13],
      "text-max-width": 9,
      "symbol-sort-key": ["-", 0, ["get", "area_km2"]],
    },
    paint: { "text-color": mapColors.parkLabel, "text-halo-color": mapColors.night, "text-halo-width": 1.5 },
  });

  // Clusters: round, dark fill, thin off-white edge, size by count, "99+" at most.
  map.addLayer({
    id: LAYER_CLUSTERS,
    type: "circle",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: isCluster,
    paint: {
      "circle-color": mapColors.night,
      "circle-opacity": 0.92,
      "circle-stroke-color": mapColors.snow,
      "circle-stroke-width": 1.5,
      "circle-radius": ["step", ["get", "count"], 15, 10, 18, 25, 21, 100, 25],
    },
  });
  map.addLayer({
    id: "places-cluster-count",
    type: "symbol",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: isCluster,
    layout: {
      "text-field": ["case", [">", ["get", "count"], 99], "99+", ["to-string", ["get", "count"]]],
      "text-font": LABEL_FONT_BOLD,
      "text-size": 12,
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: { "text-color": mapColors.snow },
  });

  const pointIconSize: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 9, 0.66, 11, 0.8, 13, 0.95, 16, 1.1];
  const pointLayout = { "icon-allow-overlap": true, "icon-size": pointIconSize };

  const isOvernight: ExpressionSpecification = ["in", ["get", "category"], ["literal", overnightCategories]];

  // Overnight places are the upper layer: their icons draw on top and MapLibre
  // places upper layers first, so their name wins over a campfire's at the same
  // spot. Icon and name stay in one layer, or a name would collide with its own icon.
  for (const [id, filter] of [
    [LAYER_POINTS_OTHER, ["all", isPoint, ["!", isOvernight]]],
    [LAYER_POINTS, ["all", isPoint, isOvernight]],
  ] as [string, FilterSpecification][]) {
    map.addLayer({
      id,
      type: "symbol",
      source: PLACES_SOURCE,
      "source-layer": "places",
      filter,
      layout: {
        ...pointLayout,
        "icon-image": ["concat", "place-", ["get", "category"]],
        "text-field": ["step", ["zoom"], "", config.labelsMinZoom, ["coalesce", ["get", "name"], ""]],
        "text-font": LABEL_FONT,
        "text-size": 12,
        "text-anchor": "top",
        "text-offset": [0, 1.4],
        "text-optional": true,
        "text-max-width": 10,
      },
      paint: {
        "text-color": mapColors.snow,
        "text-halo-color": mapColors.night,
        "text-halo-width": 1.5,
      },
    });
  }

  map.addLayer({
    id: LAYER_SELECTED,
    type: "symbol",
    source: PLACES_SOURCE,
    "source-layer": "places",
    filter: selectedFilter(null),
    layout: {
      ...pointLayout,
      "icon-image": ["concat", "place-", ["get", "category"], "-selected"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 9, 1, 13, 1.2, 16, 1.35],
    },
  });
}

type FocusPlace = { category: PlaceCategory; lon: number; lat: number };

/**
 * Selected (ember badge, larger) and hovered (ember ring) place drawn from
 * a GeoJSON source, so they show even where the tile has them in a cluster.
 */
export function addFocusLayers(map: MapLibreMap): void {
  map.addSource(FOCUS_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: LAYER_HOVER,
    type: "circle",
    source: FOCUS_SOURCE,
    filter: ["==", ["get", "role"], "hover"],
    paint: {
      "circle-radius": 20,
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": mapColors.ember,
      "circle-stroke-width": 3,
    },
  });
  map.addLayer({
    id: LAYER_FOCUS,
    type: "symbol",
    source: FOCUS_SOURCE,
    filter: ["==", ["get", "role"], "selected"],
    layout: {
      "icon-image": ["concat", "place-", ["get", "category"], "-selected"],
      "icon-size": 1.3,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
}

export function setFocusPlaces(map: MapLibreMap, selected: FocusPlace | null, hovered: FocusPlace | null): void {
  const feature = (p: FocusPlace, role: string) => ({
    type: "Feature" as const,
    properties: { role, category: p.category },
    geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
  });
  const features = [
    ...(hovered ? [feature(hovered, "hover")] : []),
    ...(selected ? [feature(selected, "selected")] : []),
  ];
  map.getSource<GeoJSONSource>(FOCUS_SOURCE)?.setData({ type: "FeatureCollection", features });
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
