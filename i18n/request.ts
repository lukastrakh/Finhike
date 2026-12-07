import { getRequestConfig } from "next-intl/server";

/**
 * Finnish only for now (SPEC: English is added in phase 3). Locale routing
 * is intentionally not used yet, so URLs stay as specified (/kartta, /reitit…).
 */
export const defaultLocale = "fi";

export default getRequestConfig(async () => ({
  locale: defaultLocale,
  timeZone: "Europe/Helsinki",
  messages: (await import(`../messages/${defaultLocale}.json`)).default,
}));
