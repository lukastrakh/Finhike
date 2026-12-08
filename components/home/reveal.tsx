"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Marks its children for the reveal animation (app/globals.css): "pending"
 * once mounted below the viewport, "shown" when it scrolls into view. Server
 * HTML has no marker, so content is visible without JavaScript. Children can
 * read the state through `onShown` (e.g. start typing).
 */
export function Reveal({
  className,
  children,
  onShown,
}: {
  className?: string;
  children: ReactNode;
  onShown?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "pending" | "shown">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setState("shown");
          observer.disconnect();
        } else {
          setState((s) => (s === "idle" ? "pending" : s));
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (state === "shown") onShown?.();
  }, [state, onShown]);

  return (
    <div ref={ref} className={className} data-reveal={state === "idle" ? undefined : state}>
      {children}
    </div>
  );
}
