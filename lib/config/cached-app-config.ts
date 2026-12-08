import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { AppConfig } from "@/config/app-config";
import { getAppConfig } from "@/lib/config/get-app-config";

/** App config cached for a few minutes, for hot paths such as map tiles and pages. */
export async function getCachedAppConfig(): Promise<AppConfig> {
  "use cache";
  cacheLife("minutes");
  cacheTag("app-config");
  return getAppConfig();
}
