import "server-only";

import type { AppConfig } from "@/config/app-config";
import { mergeAppConfig } from "@/lib/config/merge-app-config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** App config: defaults merged with overrides from the `app_config` table. */
export async function getAppConfig(): Promise<AppConfig> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.from("app_config").select("key, value");
  if (error) throw new Error(`Failed to load app_config: ${error.message}`);
  return mergeAppConfig(data ?? []);
}
