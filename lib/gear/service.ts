import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { cacheLife, cacheTag } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import type { AppConfig } from "@/config/app-config";
import { currentModel } from "@/lib/ai";
import { gearListVersion } from "@/lib/ai/prompts/gear-list";
import { GEAR_FEATURE, generateGearList } from "@/lib/gear/generate";
import { gearRouteInput, routeCentre } from "@/lib/gear/input";
import { experienceLevels, type GearInputs, type GearList, type GearResult } from "@/lib/gear/types";
import { daysBetween, gearWeather, todayInFinland } from "@/lib/gear/weather";
import { GEAR_TOKEN_PATTERN } from "@/lib/not-found/exists";
import { ipKey } from "@/lib/request-ip";
import { getRouteDetails } from "@/lib/routes/details";
import { routeTitle } from "@/lib/routes/title";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const LOCALE = "fi";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function gearRequestSchema(config: AppConfig) {
  const g = config.gearList;
  return z.object({
    slug: z.string().min(1).max(120),
    /** Pace from the search (official routes); null = the route's own days. */
    nights: z.number().int().min(0).max(config.routing.maxNights).nullable(),
    startDate: z.string().regex(DATE),
    adults: z.number().int().min(1).max(g.maxAdults),
    children: z.number().int().min(0).max(g.maxChildren),
    dog: z.boolean(),
    experience: z.enum(experienceLevels),
  });
}
export type GearRequest = z.infer<ReturnType<typeof gearRequestSchema>>;

export type CreateResult =
  | { status: "stored"; token: string }
  | { status: "rate_limited" }
  | { status: "not_found" }
  | { status: "bad_date" };

/**
 * Gear list for a route page request (SPEC "Varustelista"). The same inputs
 * (route, weather, group, experience, prompt, provider, model) within
 * aiCache.gearListDays return the stored list without an AI call. Real AI
 * calls count against rateLimits.gearListsPerDayAnonymous. onItems reports
 * streamed progress (rows written so far) while the model works.
 */
export async function createGearList(
  req: GearRequest,
  headers: Headers,
  config: AppConfig,
  onItems?: (count: number) => void,
): Promise<CreateResult> {
  const ahead = daysBetween(todayInFinland(), req.startDate);
  if (Number.isNaN(ahead) || ahead < 0 || ahead > config.gearList.maxStartDaysAhead) return { status: "bad_date" };

  const route = await getRouteDetails(req.slug, req.nights);
  if (!route) return { status: "not_found" };
  const ts = await getTranslations("search");
  const inputs: GearInputs = {
    route: gearRouteInput(route, routeTitle(route, ts)),
    startDate: req.startDate,
    weather: await gearWeather(routeCentre(route), req.startDate, route.days, config),
    group: { adults: req.adults, children: req.children, dog: req.dog },
    experience: req.experience,
  };
  const { provider, model } = currentModel("smart");
  const inputsHash = createHash("sha256")
    .update(JSON.stringify([GEAR_FEATURE, gearListVersion, LOCALE, provider, model, inputs]))
    .digest("hex");
  const supabase = createSupabaseAdminClient();

  const since = new Date(Date.now() - config.aiCache.gearListDays * 86_400_000).toISOString();
  const { data: cached } = await supabase
    .from("gear_lists")
    .select("share_token")
    .eq("inputs_hash", inputsHash)
    .gt("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (cached) return { status: "stored", token: cached.share_token };

  const { data: allowed, error } = await supabase.rpc("rate_limit_hit", {
    p_key: ipKey(headers),
    p_action: GEAR_FEATURE,
    p_limit: config.rateLimits.gearListsPerDayAnonymous,
    p_retention_hours: config.rateLimits.ipHashRetentionHours,
  });
  if (error) throw new Error(`rate_limit_hit: ${error.message}`);
  if (!allowed) return { status: "rate_limited" };

  const out = await generateGearList(inputs, config, onItems);

  const token = randomBytes(config.gearList.shareTokenBytes).toString("base64url");
  const { error: insertError } = await supabase.from("gear_lists").insert({
    route_id: route.id,
    inputs_hash: inputsHash,
    inputs,
    result: out.result,
    share_token: token,
    provider: out.provider,
    model: out.model,
  });
  if (insertError) throw new Error(`gear_lists insert: ${insertError.message}`);
  return { status: "stored", token };
}

/** A stored list by share token (immutable, cached for days). Null if unknown. */
export async function getGearList(token: string): Promise<GearList | null> {
  "use cache";
  cacheLife("days");
  cacheTag("gear-lists", `gear-list:${token}`);
  if (!GEAR_TOKEN_PATTERN.test(token)) return null;
  const { data, error } = await createSupabaseAdminClient()
    .from("gear_lists")
    .select("inputs, result, created_at, provider, model, share_token")
    .eq("share_token", token)
    .maybeSingle();
  if (error) throw new Error(`gear_lists: ${error.message}`);
  if (!data) return null;
  return {
    inputs: data.inputs as GearInputs,
    result: data.result as GearResult,
    createdAt: data.created_at,
    provider: data.provider,
    model: data.model,
    shareToken: data.share_token,
  };
}
