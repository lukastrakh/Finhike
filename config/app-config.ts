/**
 * Single source of all tunable numbers (SPEC.md, "Toimintatapa" rule 5).
 *
 * These are the defaults. Rows in the `app_config` table (key = top-level
 * section name, value = partial JSON) override them at runtime, so the admin
 * view can tune values without a deploy. Never hard-code these numbers
 * elsewhere: import from here or use `getAppConfig()`.
 */
import { z } from "zod";

import { placeCategories } from "./place-types";

const difficultyLevel = z.object({
  /** Day distance window used by the route builder (km). */
  minKmPerDay: z.number().nonnegative(),
  maxKmPerDay: z.number().positive(),
  /** Upper bound of ascent per day (m). */
  maxAscentPerDay: z.number().positive(),
});

export const appConfigSchema = z.object({
  scoring: z.object({
    /** Computed quality score = Σ weight × subscore (SPEC "Pisteytys"). */
    weights: z.object({
      scenery: z.number(),
      tranquility: z.number(),
      services: z.number(),
    }),
    /** Bayesian blend strength k in (k·computed + n·20·ā) / (k + n). */
    bayesK: z.number().positive(),
    /** Distance to water that counts as "near water" (m). */
    nearWaterM: z.number().positive(),
  }),

  difficulty: z.object({
    easy: difficultyLevel,
    moderate: difficultyLevel,
    hard: difficultyLevel,
    /** Distance limits are multiplied by this in winter season. */
    winterDistanceMultiplier: z.number().positive(),
  }),

  routing: z.object({
    /** Edge cost multipliers by terrain class (SPEC "Kaarien painot"). */
    edgeWeights: z.object({
      marked_trail: z.number(),
      connector: z.number(),
    }),
    /** Max length of a connector path from a marked route to an overnight site. */
    connectorMaxM: z.number().positive(),
    /** A start point (parking) this close to a marked route gets a vertex on it. */
    startPointMaxSnapM: z.number().positive(),
    maxStartPoints: z.number().int().positive(),
    beamWidth: z.number().int().positive(),
    /** Loop routes reusing more than this share of edges become partial_out_and_back. */
    loopMaxEdgeReuse: z.number().min(0).max(1),
    /** Two routes sharing more than this share of geometry are duplicates. */
    similarityThreshold: z.number().min(0).max(1),
    maxResults: z.number().int().positive(),
    generatedRouteCacheDays: z.number().int().positive(),
    maxSearchRadiusKm: z.number().positive(),
    searchTimeoutMs: z.number().int().positive(),
    maxNights: z.number().int().nonnegative(),
  }),

  wildCamping: z.object({
    minDistanceFromResidentialM: z.number().nonnegative(),
    preferredMaxDistanceToWaterM: z.number().positive(),
  }),

  driving: z.object({
    /** Straight-line distance × factor ≈ road distance (until phase 3). */
    straightLineFactor: z.number().positive(),
    averageSpeedKmh: z.number().positive(),
  }),

  rateLimits: z.object({
    aiSearchPerDayAnonymous: z.number().int().nonnegative(),
    gearListsPerDayAnonymous: z.number().int().nonnegative(),
    gearListsPerDayAuthenticated: z.number().int().nonnegative(),
    /** Hashed IPs are deleted after this many hours. */
    ipHashRetentionHours: z.number().int().positive(),
  }),

  aiCache: z.object({
    searchHours: z.number().positive(),
    gearListDays: z.number().positive(),
  }),

  community: z.object({
    userVerifiedMinWalked: z.number().int().positive(),
    userVerifiedMinAverage: z.number().min(1).max(5),
    conditionReportExpiryDays: z.number().int().positive(),
    reportsToHideContent: z.number().int().positive(),
  }),

  import: z.object({
    dbSizeWarningMb: z.number().positive(),
    dbSizeLimitMb: z.number().positive(),
    duplicateMergeDistanceM: z.number().positive(),
    /** Parkings, toilets and water points farther than this from the graph and overnight places are skipped. */
    serviceMaxDistanceM: z.number().positive(),
    /** Abort (write nothing) if a source returns fewer than this share of the active rows it had last time. */
    minSourceRatio: z.number().min(0).max(1),
    /** Water bodies smaller than this are ignored in water distances (m²). */
    minWaterAreaM2: z.number().nonnegative(),
    /** Distances beyond this are stored as null (near_water_m, nearest_parking_m). */
    maxDerivedDistanceM: z.number().positive(),
    elevationSampleM: z.number().positive(),
    /** Ascent/descent hysteresis: smaller ups and downs are noise. */
    ascentThresholdM: z.number().nonnegative(),
    simplifyM: z.object({
      graph: z.number().nonnegative(),
      officialRoutes: z.number().nonnegative(),
      protectedAreas: z.number().nonnegative(),
    }),
    /** Routing graph build (SPEC step 5). routing.connectorMaxM / startPointMaxSnapM apply too. */
    graph: z.object({
      duplicateM: z.number().positive(),
      gapSnapM: z.number().positive(),
      minPartM: z.number().nonnegative(),
      directLinkM: z.number().positive(),
      straightFallbackM: z.number().nonnegative(),
      pathStartM: z.number().positive(),
      pathEndM: z.number().positive(),
      minComponentM: z.number().nonnegative(),
      startVertexMinGapM: z.number().nonnegative(),
    }),
  }),

  images: z.object({
    maxLongSidePx: z.number().int().positive(),
  }),

  /** Map view (/kartta) and its vector tiles (SPEC "Karttanäkymä"). */
  map: z.object({
    /** [lon, lat] and zoom of the first view: whole Finland. */
    initialCenter: z.tuple([z.number(), z.number()]),
    initialZoom: z.number(),
    minZoom: z.number(),
    maxZoom: z.number(),
    /** Panning limit [west, south, east, north]. */
    maxBounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    /** Places are grouped into clusters below this zoom; from it on each place is an icon. */
    clusterMaxZoom: z.number().int().positive(),
    /** Cluster grid cell size on screen (px). */
    clusterCellPx: z.number().int().positive(),
    /** Official routes are drawn from this zoom on (tiles are large below it). */
    routesMinZoom: z.number().int().nonnegative(),
    /** Route line simplification tolerance on screen (px). */
    routesSimplifyPx: z.number().positive(),
    /** Highest zoom of our place and route tiles (overzoomed above; must be ≥ clusterMaxZoom). */
    dataTileMaxZoom: z.number().int().positive(),
    /** Clicking a cluster zooms in by this many levels. */
    clusterZoomStep: z.number().positive(),
    /** Highest zoom of the MML background tiles (overzoomed above). */
    backgroundMaxZoom: z.number().int().positive(),
    /** Zoom used when the map is opened on a single place. */
    placeZoom: z.number(),
    /** Categories visible before the visitor changes anything. */
    defaultCategories: z.array(z.enum(placeCategories)),
    /** CDN / browser cache lifetimes of tiles, style and glyphs (s). */
    tileCache: z.object({
      browserMaxAgeS: z.number().int().nonnegative(),
      cdnMaxAgeS: z.number().int().nonnegative(),
      staleWhileRevalidateS: z.number().int().nonnegative(),
    }),
  }),

  /** Place page (/kohteet/[id]). */
  places: z.object({
    /** Official routes closer than this are listed as "routes passing by" (m). */
    routesWithinM: z.number().positive(),
    routesLimit: z.number().int().positive(),
  }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
export type AppConfigSection = keyof AppConfig;

export const defaultAppConfig: AppConfig = {
  scoring: {
    weights: { scenery: 0.4, tranquility: 0.3, services: 0.3 },
    bayesK: 5,
    nearWaterM: 200,
  },

  difficulty: {
    // easy.minKmPerDay (5) and hard.maxKmPerDay (30) are the route builder's
    // day-distance bounds, confirmed by the owner on 2026-12-07.
    easy: { minKmPerDay: 5, maxKmPerDay: 12, maxAscentPerDay: 300 },
    moderate: { minKmPerDay: 12, maxKmPerDay: 20, maxAscentPerDay: 700 },
    hard: { minKmPerDay: 20, maxKmPerDay: 30, maxAscentPerDay: 1500 },
    winterDistanceMultiplier: 0.7,
  },

  routing: {
    edgeWeights: {
      marked_trail: 1.0,
      connector: 1.3,
    },
    connectorMaxM: 1000,
    startPointMaxSnapM: 300,
    maxStartPoints: 30,
    beamWidth: 5,
    loopMaxEdgeReuse: 0.2,
    similarityThreshold: 0.7,
    maxResults: 20,
    generatedRouteCacheDays: 7,
    maxSearchRadiusKm: 50,
    searchTimeoutMs: 8000,
    maxNights: 5,
  },

  wildCamping: {
    minDistanceFromResidentialM: 150,
    preferredMaxDistanceToWaterM: 200,
  },

  driving: {
    straightLineFactor: 1.3,
    averageSpeedKmh: 70,
  },

  rateLimits: {
    aiSearchPerDayAnonymous: 20,
    gearListsPerDayAnonymous: 5,
    gearListsPerDayAuthenticated: 20,
    ipHashRetentionHours: 48,
  },

  aiCache: {
    searchHours: 24,
    gearListDays: 7,
  },

  community: {
    userVerifiedMinWalked: 3,
    userVerifiedMinAverage: 3.5,
    conditionReportExpiryDays: 60,
    reportsToHideContent: 3,
  },

  import: {
    dbSizeWarningMb: 400,
    dbSizeLimitMb: 500,
    duplicateMergeDistanceM: 50,
    serviceMaxDistanceM: 500,
    minSourceRatio: 0.8,
    minWaterAreaM2: 10000,
    maxDerivedDistanceM: 5000,
    elevationSampleM: 25,
    ascentThresholdM: 3,
    simplifyM: { graph: 2, officialRoutes: 5, protectedAreas: 10 },
    graph: {
      duplicateM: 15,
      gapSnapM: 25,
      minPartM: 50,
      directLinkM: 30,
      straightFallbackM: 100,
      pathStartM: 75,
      pathEndM: 15,
      minComponentM: 200,
      startVertexMinGapM: 50,
    },
  },

  images: {
    maxLongSidePx: 1600,
  },

  map: {
    initialCenter: [25.7, 65.0],
    initialZoom: 4.4,
    minZoom: 4,
    maxZoom: 17,
    maxBounds: [15.0, 58.5, 36.0, 70.6],
    clusterMaxZoom: 11,
    clusterCellPx: 72,
    routesMinZoom: 8,
    routesSimplifyPx: 1,
    dataTileMaxZoom: 13,
    clusterZoomStep: 2,
    backgroundMaxZoom: 14,
    placeZoom: 13,
    defaultCategories: [
      "lean_to",
      "kota",
      "wilderness_hut",
      "reservable_hut",
      "camp_site",
      "campfire",
      "viewpoint",
    ],
    tileCache: {
      browserMaxAgeS: 3600,
      cdnMaxAgeS: 86400,
      staleWhileRevalidateS: 604800,
    },
  },

  places: {
    routesWithinM: 300,
    routesLimit: 10,
  },
};
