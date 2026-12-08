import "server-only";

import { getServerEnv } from "@/lib/env";

/**
 * Fetches an MML open data resource. The API key goes in the Basic auth
 * username (MML convention), never in a URL that could be logged or cached.
 */
export async function mmlFetch(url: string): Promise<Response> {
  const key = getServerEnv().MML_API_KEY;
  if (!key) throw new Error("MML_API_KEY is not set");
  return fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` },
    cache: "no-store",
  });
}
