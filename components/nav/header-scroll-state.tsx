"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect } from "react";

/**
 * Marks the site header with data-scrolled once the page's top photo
 * ([data-nav-overlay]) has scrolled under it; the CSS in globals.css then
 * turns the transparent header back into the solid bar. Re-checked on every
 * client navigation (usePathname), so it works across pages.
 */
export function HeaderScrollState() {
  return (
    <Suspense fallback={null}>
      <Watcher />
    </Suspense>
  );
}

function Watcher() {
  const pathname = usePathname();
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!header) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Cache Components keeps earlier pages in the DOM, hidden: only a visible
      // overlay counts (otherwise the header stays fixed over a normal page).
      const photo =
        [...document.querySelectorAll<HTMLElement>("[data-nav-overlay]")].find((el) => el.getClientRects().length > 0) ?? null;
      header.toggleAttribute("data-no-overlay", !photo);
      // Solid as soon as the page has scrolled by a header height (page text would
      // otherwise show through the transparent bar), or the photo is gone.
      const past = !photo || window.scrollY >= header.offsetHeight || photo.getBoundingClientRect().bottom <= header.offsetHeight;
      header.toggleAttribute("data-scrolled", past);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);
  return null;
}
