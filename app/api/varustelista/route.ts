import type { NextRequest } from "next/server";

import { getCachedAppConfig } from "@/lib/config/cached-app-config";
import { createGearList, gearRequestSchema } from "@/lib/gear/service";

/** The smart model streams the list; the target is well under a minute. */
export const maxDuration = 300;

/**
 * Gear list for a route, as newline-delimited JSON so the form can show
 * progress while the model writes:
 *   { "type": "progress", "items": 12 }   (zero or more)
 *   { "type": "result", "status": "stored", "token": "…" }
 *   { "type": "result", "status": "rate_limited" | "not_found" | "bad_date" }
 *   { "type": "error" }                   (the AI call failed)
 * An invalid body is a plain 400 JSON response.
 */
export async function POST(req: NextRequest) {
  const config = await getCachedAppConfig();
  const parsed = gearRequestSchema(config).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        const result = await createGearList(parsed.data, req.headers, config, (items) =>
          send({ type: "progress", items }),
        );
        send({ type: "result", ...result });
      } catch (err) {
        console.error("gear list failed:", err instanceof Error ? err.message : err);
        send({ type: "error" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
