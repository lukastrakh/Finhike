import { NextResponse } from "next/server";

/**
 * Search result URLs (/?q=…, /kartta?q=…) are not indexed: they depend on
 * free text and the AI. The page itself is the same for everyone; known bots
 * never trigger the AI (lib/bots.ts).
 */
export function proxy() {
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, follow");
  return response;
}

export const config = {
  matcher: [
    { source: "/", has: [{ type: "query", key: "q" }] },
    { source: "/kartta", has: [{ type: "query", key: "q" }] },
  ],
};
