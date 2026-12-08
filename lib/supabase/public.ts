import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * Anonymous Supabase client without cookies (publishable key, RLS applies).
 * For public data inside "use cache" functions and route handlers, where
 * reading cookies is not allowed or not wanted.
 */
export function createSupabasePublicClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
