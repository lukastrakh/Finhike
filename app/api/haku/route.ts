import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { parseSearchParams } from "@/lib/search/filters";
import { searchResults } from "@/lib/search/results";

// searchResults answers within search.requestBudgetMs; this is only a safety cap.
export const maxDuration = 30;

/** Trip search results for the filters in the query string (same parameters as the page URL). */
export async function GET(req: NextRequest) {
  const config = await getCachedAppConfig();
  const filters = parseSearchParams(req.nextUrl.searchParams, config.search.driveTimesMin);
  try {
    const body = await searchResults(filters, config);
    return Response.json(body, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (err) {
    console.error("search failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "search_failed" }, { status: 502 });
  }
}
