"use client";

import { useEffect } from "react";

/**
 * Scrolls to the URL hash after mount. Put it inside streamed (Suspense)
 * content whose anchors did not exist when the browser tried to scroll.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return null;
}
