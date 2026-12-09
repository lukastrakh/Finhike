/**
 * Site navigation: guide topics and sports (decision 9.12.2026).
 *
 * Guide topics are sections of /opas (anchor = id); their titles and texts
 * are in messages (guide.topics.<id>).
 *
 * Sports: the "Lajit" menu. Add a sport with one line, for example
 *   { slug: "melonta", href: "/lajit/melonta", name: { fi: "Melonta" } },
 * The name is data per locale (like place names), so no message key is
 * needed. With an empty list the menu says "Uusia lajeja tulossa pian".
 */
export const guideTopics = [
  "ensimmainen-yo",
  "jokamiehenoikeudet",
  "tulenteko",
  "autiotupaetiketti",
  "varusteet",
] as const;
export type GuideTopic = (typeof guideTopics)[number];

/** Guide sections linked from the home "Ensimmäinen retki?" section. */
export const firstTripTopics: GuideTopic[] = ["ensimmainen-yo", "tulenteko", "jokamiehenoikeudet"];

/** Extra section of /opas that is not in the menu. */
export const guideSafetyId = "turvallisuus";

export type Sport = {
  slug: string;
  href: string;
  name: { fi: string; en?: string };
};

export const sports: Sport[] = [];

/** Pages that exist only as "Tulossa pian" placeholders for now. */
export const comingSoonPages = ["omat", "kirjaudu", "yhteistyo", "tietosuoja", "kayttoehdot"] as const;
export type ComingSoonPage = (typeof comingSoonPages)[number];

/** When the guide texts were last checked against their sources (ISO date). */
export const guideCheckedDate = "2026-12-08";
