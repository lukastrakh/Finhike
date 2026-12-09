"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isKnownBot } from "@/lib/bots";
import { hasFilters, parseSearchParams, resultsKey, toSearchParams, type SearchFilters } from "@/lib/search/filters";
import type { SearchClientConfig } from "@/lib/search/client-config";
import type { SearchResponse } from "@/lib/search/types";

export type { SearchClientConfig };

export type SearchNotice = "notTrip" | "rateLimited" | "aiError" | "needsLocation" | "locationDenied";

type ResultsState = { key: string; data?: SearchResponse; error?: boolean };

type ParseResponse =
  | { status: "ok"; filters: SearchFilters; needsLocation: boolean }
  | { status: "not_trip" }
  | { status: "rate_limited" };

export function geolocate(timeoutMs: number): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: timeoutMs, maximumAge: timeoutMs * 6 },
    );
  });
}

/**
 * Trip search state: filters live in the URL (shareable, back button works),
 * results are fetched from /api/haku whenever the filters define a search,
 * and the AI search turns free text into filters.
 */
export function useTripSearch(config: SearchClientConfig, opts?: { targetPath?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const filters = useMemo(() => parseSearchParams(params, config.driveTimesMin), [params, config.driveTimesMin]);
  const active = hasFilters(filters);
  const key = resultsKey(filters);

  const targetPath = opts?.targetPath;
  const setFilters = useCallback(
    (next: SearchFilters, o?: { replace?: boolean }) => {
      // Search from another page (home): open the target page with the filters.
      if (targetPath && targetPath !== pathname) {
        const qs = toSearchParams(next).toString();
        router.push(`${targetPath}${qs ? `?${qs}` : ""}`);
        return;
      }
      const qs = toSearchParams(next, new URLSearchParams(window.location.search)).toString();
      // Keep the map position (#zoom/lat/lon) on the map page.
      const url = `${pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      if (o?.replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [pathname, router, targetPath],
  );

  const [results, setResults] = useState<ResultsState | null>(null);
  useEffect(() => {
    if (!active) return;
    const ac = new AbortController();
    fetch(`/api/haku?${key}`, { signal: ac.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setResults({ key, data: (await res.json()) as SearchResponse });
      })
      .catch((err: unknown) => {
        if (!ac.signal.aborted) {
          console.error(err);
          setResults({ key, error: true });
        }
      });
    return () => ac.abort();
  }, [active, key]);

  const current = active && results?.key === key ? results : null;
  const status: "idle" | "loading" | "error" | "done" = !active
    ? "idle"
    : !current
      ? "loading"
      : current.error
        ? "error"
        : "done";

  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<SearchNotice | null>(null);

  const submitQuery = useCallback(
    async (text: string, opts?: { replace?: boolean }) => {
      const q = text.trim().slice(0, config.queryMaxChars);
      if (!q) return;
      setPending(true);
      setNotice(null);
      try {
        const res = await fetch("/api/haku/tulkitse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ q }),
        });
        if (res.status === 429) return setNotice("rateLimited");
        if (!res.ok) return setNotice("aiError");
        const body = (await res.json()) as ParseResponse;
        if (body.status === "not_trip") return setNotice("notTrip");
        if (body.status === "rate_limited") return setNotice("rateLimited");
        let next: SearchFilters = { ...body.filters, q };
        if (body.needsLocation && next.lat === undefined) {
          const pos = await geolocate(config.geolocationTimeoutMs);
          if (pos) next = { ...next, lat: pos.lat, lon: pos.lon, place: undefined };
          else setNotice("needsLocation");
        }
        setFilters(next, { replace: opts?.replace });
      } catch (err) {
        console.error(err);
        setNotice("aiError");
      } finally {
        setPending(false);
      }
    },
    [config.queryMaxChars, config.geolocationTimeoutMs, setFilters],
  );

  // A bare ?q=… (shared link, search engines' site search) is interpreted once,
  // through the same cached and rate-limited endpoint. Bots never trigger it.
  const interpretedQ = useRef<string | null>(null);
  useEffect(() => {
    if (!filters.q || active || interpretedQ.current === filters.q) return;
    if (navigator.webdriver || isKnownBot(navigator.userAgent)) return;
    const q = filters.q;
    // Deferred: the effect only syncs the URL to the search, state changes happen in the callback.
    const id = window.setTimeout(() => {
      interpretedQ.current = q;
      void submitQuery(q, { replace: true });
    }, 0);
    return () => window.clearTimeout(id);
  }, [filters.q, active, submitQuery]);

  return {
    filters,
    setFilters,
    active,
    status,
    data: current?.data ?? null,
    pending,
    notice,
    setNotice,
    submitQuery,
    config,
  };
}

export type TripSearch = ReturnType<typeof useTripSearch>;
