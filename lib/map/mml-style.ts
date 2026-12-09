import {
  backgroundSourceId,
  ORIGIN_PLACEHOLDER,
  darkMapping,
  hiddenLayers,
  labelHaloColor,
  layerPaintOverrides,
  roadLineColor,
  warmTint,
} from "@/config/map-style";

/**
 * Rewrites an MML style JSON: points its sources at our proxies and, for
 * the dark theme (used on every map), recolours every layer. The light
 * theme keeps MML's own background map colours. `origin` is a placeholder the client replaces with its own
 * origin (MapLibre needs absolute tile URLs).
 */

type Hsla = { h: number; s: number; l: number; a: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function rgbToHsl(r: number, g: number, b: number, a: number): Hsla {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l, a };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l, a };
}

/** Parses #rgb, #rrggbb, #rrggbbaa, rgb(a)() and hsl(a)(); null for anything else. */
export function parseColor(input: string): Hsla | null {
  const str = input.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(str);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return rgbToHsl(n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1);
  }
  const fn = /^(rgba?|hsla?)\(([^)]+)\)$/.exec(str);
  if (!fn) return null;
  const parts = fn[2].split(/[,\s/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (p: string) => parseFloat(p);
  const alpha = parts[3] !== undefined ? clamp01(num(parts[3]) / (parts[3].endsWith("%") ? 100 : 1)) : 1;
  if (fn[1].startsWith("rgb")) return rgbToHsl(num(parts[0]), num(parts[1]), num(parts[2]), alpha);
  return { h: num(parts[0]), s: clamp01(num(parts[1]) / 100), l: clamp01(num(parts[2]) / 100), a: alpha };
}

function toCss({ h, s, l, a }: Hsla): string {
  const r = (v: number) => Math.round(v * 10) / 10;
  return `hsla(${r(h)}, ${r(s * 100)}%, ${r(l * 100)}%, ${r(a * 100) / 100})`;
}

type MappingKind = keyof typeof darkMapping;

function darken(color: Hsla, kind: MappingKind): Hsla {
  const m = darkMapping[kind];
  const dark = { h: color.h, s: color.s * m.saturation, l: m.minL + (1 - color.l) * m.rangeL, a: color.a };
  if (kind !== "text" && dark.s < warmTint.greyBelow) {
    return { ...dark, h: warmTint.hue, s: Math.max(dark.s, warmTint.saturation) };
  }
  return dark;
}

/** Walks a paint value (plain colour or expression) and maps every colour string. */
function mapValue(value: unknown, kind: MappingKind): unknown {
  if (typeof value === "string") {
    const c = parseColor(value);
    return c ? toCss(darken(c, kind)) : value;
  }
  if (Array.isArray(value)) return value.map((v) => mapValue(v, kind));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapValue(v, kind)]));
  }
  return value;
}

type StyleLayer = { id: string; type: string; paint?: Record<string, unknown>; [k: string]: unknown };
type StyleJson = { layers: StyleLayer[]; sources: Record<string, unknown>; glyphs?: string; [k: string]: unknown };

export type MapTheme = "light" | "dark";

export function rewriteMmlStyle(style: StyleJson, opts: { maxZoom: number; theme: MapTheme }): StyleJson {
  const kept = opts.theme === "light" ? style.layers : style.layers.filter((l) => !hiddenLayers.includes(l.id));
  const layers = kept.map((layer) => {
    if (!layer.paint || opts.theme === "light") return layer;
    const overrides: Record<string, unknown> = { ...layerPaintOverrides[layer.id] };
    const road = layer.type === "line" ? roadLineColor(layer.id) : null;
    if (road && !overrides["line-color"]) overrides["line-color"] = road;
    const paint: Record<string, unknown> = {};
    for (const [prop, value] of Object.entries(layer.paint)) {
      const override = overrides[prop];
      if (override !== undefined) paint[prop] = override;
      else if (prop === "text-halo-color") paint[prop] = labelHaloColor;
      else if (prop === "text-color") paint[prop] = mapValue(value, "text");
      else if (prop.endsWith("-color")) paint[prop] = mapValue(value, layer.type === "line" ? "line" : "fill");
      else paint[prop] = value;
    }
    // Overrides for properties the MML layer does not set (e.g. line opacity).
    for (const [prop, value] of Object.entries(overrides)) if (!(prop in paint)) paint[prop] = value;
    return { ...layer, paint };
  });

  return {
    version: 8,
    name: `finhike-${opts.theme}`,
    sources: {
      [backgroundSourceId]: {
        type: "vector",
        tiles: [`${ORIGIN_PLACEHOLDER}/api/map/bg/{z}/{x}/{y}`],
        minzoom: 0,
        maxzoom: opts.maxZoom,
      },
    },
    glyphs: `${ORIGIN_PLACEHOLDER}/api/map/glyphs/{fontstack}/{range}`,
    layers: layers.map((l) => ("source" in l ? { ...l, source: backgroundSourceId } : l)),
  };
}
