import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { PartnerProduct } from "@/lib/gear/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Active partner products valid now, one per item_key (the newest), for the
 * gear list view. Read only when a list is displayed: the AI never sees
 * these. Cached for minutes so a product's start or end shows up soon.
 */
export async function getPartnerProducts(): Promise<Record<string, PartnerProduct>> {
  "use cache";
  cacheLife("minutes");
  cacheTag("partner-products");
  const now = new Date().toISOString();
  const { data, error } = await createSupabaseAdminClient()
    .from("partner_products")
    .select("id, item_key, partner, product_name, price_eur, image_url")
    .eq("active", true)
    .lte("valid_from", now)
    .or(`valid_until.is.null,valid_until.gt.${now}`)
    .order("created_at", { ascending: false });
  if (error) {
    // The list works without partner cards.
    console.error("partner_products:", error.message);
    return {};
  }
  const byKey: Record<string, PartnerProduct> = {};
  for (const p of data) {
    byKey[p.item_key] ??= {
      id: p.id,
      itemKey: p.item_key,
      partner: p.partner,
      productName: p.product_name,
      priceEur: p.price_eur == null ? null : Number(p.price_eur),
      imageUrl: p.image_url,
    };
  }
  return byKey;
}
