import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Partner product link from a gear list: counts the click per product and
 * day (no personal data) and redirects to the partner's affiliate URL.
 * Unknown, inactive or expired products go to the front page.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/kumppani/[id]">) {
  const { id } = await ctx.params;
  let url: string | null = null;
  if (UUID.test(id)) {
    const { data, error } = await createSupabaseAdminClient().rpc("partner_click", { p_id: id });
    if (error) console.error("partner_click:", error.message);
    else url = typeof data === "string" ? data : null;
  }
  return new Response(null, {
    status: 302,
    headers: { Location: url ?? new URL("/", req.url).toString(), "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
