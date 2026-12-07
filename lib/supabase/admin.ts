import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getServerEnv } from "@/lib/env";

/**
 * Privileged Supabase client (secret key → service_role). Server-only: used
 * for writes through server-side functions and for tables that are not
 * readable by visitors (e.g. app_config, rate_limits, import_runs).
 * Bypasses RLS, but still needs explicit GRANTs to service_role in migrations.
 */
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
