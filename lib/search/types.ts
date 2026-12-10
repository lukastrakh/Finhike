/** Search API response types (shared by the server and the browser). */

export type RouteResult = {
  id: string;
  slug: string;
  name: string | null;
  kind: "official" | "generated" | "curated";
  trustBadge: string;
  lengthKm: number;
  days: number;
  ascentM: number | null;
  connectorKm: number;
  difficulty: "easy" | "moderate" | "hard";
  shape: "loop" | "partial_out_and_back" | "out_and_back" | "point_to_point";
  score: number | null;
  subscores: { scenery: number | null; tranquility: number | null; services: number | null };
  distanceKm: number | null;
  /** Farther than search.farKm from the searched place: listed after the nearer routes, in their own section. */
  isFar: boolean;
  overnights: { type: string; name: string | null }[];
  /** Day split (official routes: empty when their overnight places do not allow one): the last day has no overnight. */
  stages: { day: number; km: number; type: string | null; name: string | null; point: [number, number] | null }[];
  highlights: string[];
  bbox: [number, number, number, number];
  geometry: GeoJSON.Geometry;
};

export type SearchResponse = {
  routes: RouteResult[];
  centre: { label: string | null; lat: number; lon: number } | null;
  radiusKm: number | null;
  /** Multi-day routes were built for this search (needs a centre and a duration). */
  built: boolean;
  timedOut: boolean;
};
