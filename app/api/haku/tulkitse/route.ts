import type { NextRequest } from "next/server";
import { z } from "zod";

import { isKnownBot } from "@/lib/bots";
import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { parseQuery } from "@/lib/search/parse-query";

export const maxDuration = 30;

const bodySchema = z.object({ q: z.string().trim().min(1) });

/**
 * AI search: free text → filters. Same text comes from ai_cache; real AI
 * calls count against the per-IP daily limit (429 when used up). Known bots
 * get 403 without an AI call.
 */
export async function POST(req: NextRequest) {
  if (isKnownBot(req.headers.get("user-agent"))) return Response.json({ error: "bot" }, { status: 403 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const config = await getCachedAppConfig();
  try {
    const result = await parseQuery(parsed.data.q, req.headers, config);
    if (result.status === "rate_limited") return Response.json(result, { status: 429 });
    return Response.json(result);
  } catch (err) {
    console.error("query parsing failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "ai_failed" }, { status: 502 });
  }
}
