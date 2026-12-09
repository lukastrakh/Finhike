import { NextResponse, type NextRequest } from "next/server";

import { planPath } from "@/config/site";
import { existenceCheckedPrefixes, pageExists, type ExistenceCheckedPrefix } from "@/lib/not-found/exists";
import { searchParamKeys } from "@/lib/search/filters";

/** Any path without a page: renders app/not-found.tsx with status 404. */
const notFoundPath = "/sivua-ei-loydy";

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * - Old home search URLs (/?q=…, /?kesto=… etc.) moved to /suunnittele:
 *   permanent redirect with the same parameters.
 * - Unknown /reitit, /kohteet and /varustelista addresses get a real 404: those
 *   pages stream, so their status cannot change after the shell is sent.
 * - Search result URLs (/suunnittele?…, /kartta?q=…) are not indexed: they
 *   depend on free text and the AI. Known bots never trigger the AI (lib/bots.ts).
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const [, prefix, key, ...rest] = pathname.split("/");
  if (rest.length === 0 && existenceCheckedPrefixes.includes(prefix as ExistenceCheckedPrefix)) {
    if (!(await pageExists(prefix as ExistenceCheckedPrefix, safeDecode(key ?? "")))) {
      return NextResponse.rewrite(new URL(notFoundPath, request.url), { status: 404 });
    }
    return NextResponse.next();
  }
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
  matcher: ["/", "/kartta", "/suunnittele", "/reitit/:slug", "/kohteet/:id", "/kohteet", "/varustelista/:token"],
};
