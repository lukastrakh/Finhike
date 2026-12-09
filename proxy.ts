import { NextResponse, type NextRequest } from "next/server";

import { planPath } from "@/config/site";
import { searchParamKeys } from "@/lib/search/filters";

/**
 * - Old home search URLs (/?q=…, /?kesto=… etc.) moved to /suunnittele:
 *   permanent redirect with the same parameters.
 * - Search result URLs (/suunnittele?…, /kartta?q=…) are not indexed: they
 *   depend on free text and the AI. Known bots never trigger the AI (lib/bots.ts).
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/") {
    if (!searchParamKeys.some((k) => searchParams.has(k))) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = planPath;
    return NextResponse.redirect(url, 308);
  }
  const isSearch = pathname === planPath ? searchParamKeys.some((k) => searchParams.has(k)) : searchParams.has("q");
  const response = NextResponse.next();
  if (isSearch) response.headers.set("X-Robots-Tag", "noindex, follow");
  return response;
}

export const config = {
  matcher: ["/", "/kartta", "/suunnittele"],
};
