/**
 * Finnish regions (maakunnat) for the home "Retkeile Suomessa" list. Each
 * links to /suunnittele with the region's rough centre as the search point.
 * driveTimeMin overrides home.exploreRegionDriveTimeMin for large regions
 * (must be one of search.driveTimesMin). Ahvenanmaa is left out: islands
 * the road-distance search does not suit.
 */
export type Region = { name: string; lat: number; lon: number; driveTimeMin?: number };

export const regions: Region[] = [
  { name: "Uusimaa", lat: 60.35, lon: 24.85 },
  { name: "Varsinais-Suomi", lat: 60.55, lon: 22.45 },
  { name: "Satakunta", lat: 61.45, lon: 22.05 },
  { name: "Kanta-Häme", lat: 60.95, lon: 24.25 },
  { name: "Pirkanmaa", lat: 61.65, lon: 23.75 },
  { name: "Päijät-Häme", lat: 61.1, lon: 25.75 },
  { name: "Kymenlaakso", lat: 60.75, lon: 26.75 },
  { name: "Etelä-Karjala", lat: 61.1, lon: 28.15 },
  { name: "Etelä-Savo", lat: 61.85, lon: 27.55 },
  { name: "Pohjois-Savo", lat: 63.0, lon: 27.4 },
  { name: "Pohjois-Karjala", lat: 62.85, lon: 30.0 },
  { name: "Keski-Suomi", lat: 62.4, lon: 25.6 },
  { name: "Etelä-Pohjanmaa", lat: 62.75, lon: 23.0 },
  { name: "Pohjanmaa", lat: 63.0, lon: 21.9 },
  { name: "Keski-Pohjanmaa", lat: 63.75, lon: 23.85 },
  { name: "Pohjois-Pohjanmaa", lat: 64.9, lon: 26.4 },
  { name: "Kainuu", lat: 64.4, lon: 28.4 },
  { name: "Lappi", lat: 67.5, lon: 26.5, driveTimeMin: 180 },
];
