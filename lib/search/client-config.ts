import type { AppConfig } from "@/config/app-config";

/** Search settings the browser needs (passed from the server config). */
export type SearchClientConfig = Pick<
  AppConfig["search"],
  "driveTimesMin" | "queryMaxChars" | "minScoreStep" | "geolocationTimeoutMs"
>;

export function pickSearchClientConfig(search: AppConfig["search"]): SearchClientConfig {
  return {
    driveTimesMin: search.driveTimesMin,
    queryMaxChars: search.queryMaxChars,
    minScoreStep: search.minScoreStep,
    geolocationTimeoutMs: search.geolocationTimeoutMs,
  };
}
