/**
 * Known crawlers, link-preview fetchers and headless tools. They get the
 * plain page: a ?q= search is never sent to the AI for them (checked in the
 * browser and again in /api/haku/tulkitse).
 */
const BOT_UA =
  /bot\b|crawl|spider|slurp|bingpreview|mediapartners|facebookexternalhit|facebot|embedly|quora link preview|outbrain|pinterest|vkshare|w3c_validator|whatsapp|telegram|discord|skype|slack|linkedin|redditbot|applebot|yandex|baidu|duckduck|semrush|ahrefs|mj12|petalbot|bytespider|gptbot|claudebot|perplexity|ccbot|headlesschrome|lighthouse|chrome-lighthouse|pagespeed|google-inspectiontool|googleother|storebot|adsbot|feedfetcher|python-requests|curl\/|wget\//i;

export function isKnownBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}
