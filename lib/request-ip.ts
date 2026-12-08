import "server-only";

import { createHmac } from "node:crypto";

import { getServerEnv } from "@/lib/env";

/**
 * Rate-limit key for a request: HMAC of the client IP, so the IP itself is
 * never stored (rows are deleted after rateLimits.ipHashRetentionHours).
 * IP_HASH_SECRET is the HMAC key; without it the Supabase secret key is used.
 */
export function ipKey(headers: Headers): string {
  const ip =
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
  const env = getServerEnv();
  return createHmac("sha256", env.IP_HASH_SECRET ?? env.SUPABASE_SECRET_KEY)
    .update(ip)
    .digest("hex")
    .slice(0, 32);
}
