import "server-only";

import type { AppConfig } from "@/config/app-config";

/** Cache-Control for map resources that change at most weekly (import). */
export function tileCacheHeaders(cache: AppConfig["map"]["tileCache"]): HeadersInit {
  return {
    "Cache-Control": `public, max-age=${cache.browserMaxAgeS}, s-maxage=${cache.cdnMaxAgeS}, stale-while-revalidate=${cache.staleWhileRevalidateS}`,
  };
}

/** Parses z/x/y route params; null if not a valid tile address within the zoom range. */
export function parseTile(
  params: { z: string; x: string; y: string },
  zoom: { min: number; max: number },
): { z: number; x: number; y: number } | null {
  const [z, x, y] = [params.z, params.x, params.y].map((v) => (/^\d+$/.test(v) ? Number(v) : NaN));
  if ([z, x, y].some(Number.isNaN)) return null;
  if (z < zoom.min || z > zoom.max) return null;
  const n = 2 ** z;
  if (x >= n || y >= n) return null;
  return { z, x, y };
}

/** Supabase returns bytea as a "\x…" hex string. */
export function byteaToBuffer(value: unknown): Buffer {
  if (typeof value !== "string" || !value.startsWith("\\x")) return Buffer.alloc(0);
  return Buffer.from(value.slice(2), "hex");
}

export const MVT_CONTENT_TYPE = "application/vnd.mapbox-vector-tile";
