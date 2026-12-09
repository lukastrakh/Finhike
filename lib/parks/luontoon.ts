import { luontoon } from "@/config/site";

/** luontoon.fi page of a national park, or null if it has none we know of. */
export function luontoonParkUrl(parkName: string): string | null {
  if (parkName in luontoon.slugOverrides) {
    const slug = luontoon.slugOverrides[parkName];
    return slug ? luontoon.parkBaseUrl + slug : null;
  }
  const slug = parkName
    .replace(/\s*\(.*\)\s*$/, "")
    .toLowerCase()
    .replace(/[äå]/g, "a")
    .replace(/ö/g, "o")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return luontoon.parkBaseUrl + slug;
}
