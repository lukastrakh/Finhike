"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const PREFIX = "finhike:gear:";
const EVENT = "finhike-gear-ticks";

function read(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

/**
 * Packed items of a gear list, kept in localStorage per share token
 * (SPEC: rastit tallentuvat selaimeen).
 */
export function useTicks(storageKey: string) {
  const stored = useSyncExternalStore(subscribe, () => read(storageKey), () => "");

  const ticks = useMemo(() => {
    try {
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []);
    } catch {
      return new Set<string>();
    }
  }, [stored]);

  const write = useCallback(
    (next: Set<string>) => {
      try {
        if (next.size) localStorage.setItem(PREFIX + storageKey, JSON.stringify([...next]));
        else localStorage.removeItem(PREFIX + storageKey);
      } catch {
        // Storage full or blocked: ticks just are not kept.
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [storageKey],
  );

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(ticks);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      write(next);
    },
    [ticks, write],
  );

  const clear = useCallback(() => write(new Set()), [write]);

  return { ticks, toggle, clear };
}
