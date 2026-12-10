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
    /** A path sample this close to a road counts as "on a road" (m). */
    onRoadM: z.number().positive(),
    /** Distance from buildings / residential areas is capped here (m): farther is "far enough". */
    settlementCapM: z.number().positive(),
    /** Road crossings closer than this to each other are one crossing (junctions) (m). */
    crossingMergeM: z.number().positive(),
    /** Viewpoints this close to a route count for the scenery subscore (m). */
    viewpointWithinM: z.number().positive(),
    /** Break/overnight places, water points, toilets and campfires this close to a route count as services (m). */
    servicesWithinM: z.number().positive(),
    /** Official (Lipas) routes are matched to graph edges whose midpoint is this close (m), for the score distribution. */
    officialRouteEdgeMatchM: z.number().positive(),
    /** Official routes shorter than this are left out of the score distribution (km). */
    distributionMinRouteKm: z.number().nonnegative(),
    /** Official routes whose matched graph length is below this share of their own length are left out. */
    officialRouteMinMatchShare: z.number().min(0).max(1),
  }),

  difficulty: z.object({
    easy: difficultyLevel,
    moderate: difficultyLevel,
    hard: difficultyLevel,
    /** Distance limits are multiplied by this in winter season. */
    winterDistanceMultiplier: z.number().positive(),
    /**
     * Terrain criterion per day stage: share of unmarked connector path above
     * which the stage is moderate / hard (marked trails count as easy terrain).
     */
    terrain: z.object({
      moderateUnmarkedShare: z.number().min(0).max(1),
      hardUnmarkedShare: z.number().min(0).max(1),
    }),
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
    /**
     * Edge reuse = share of the walked length on edges walked more than once.
     * Loops above this become partial_out_and_back (decision 7.12.2026).
     */
    loopMaxEdgeReuse: z.number().min(0).max(1),
    /** Routes back at their start with at least this reuse are out_and_back. */
    outAndBackMinReuse: z.number().min(0).max(1),
    /** Loop closing leg: edges already walked cost this many times more, so the way back avoids them. */
    loopReusePenalty: z.number().min(1),
    /** Loop closing legs re-routed per search (best overnight preference first); the rest keep the shortest way back. */
    maxLoopReroutes: z.number().int().nonnegative(),
    /** The way back of a loop is searched within the route's bounding box plus this margin (km). */
    loopRerouteMarginKm: z.number().positive(),
    /** An official route whose ends are this close to each other is a loop (m). */
    officialLoopEndpointM: z.number().positive(),
    /**
     * An official route whose first half and reversed second half stay within
     * this distance of each other (Hausdorff, m) is retraced: out_and_back.
     */
    officialOutAndBackMatchM: z.number().positive(),
    /**
     * Official route parts this close end to end are chained (m); a chain whose
     * ends are within min(this, length × officialLoopGapShare) is a loop (Lipas
     * lines often stop short of the start).
     */
    officialLoopGapM: z.number().positive(),
    officialLoopGapShare: z.number().min(0).max(1),
    /** Two routes sharing more than this share of geometry are duplicates. */
    similarityThreshold: z.number().min(0).max(1),
    /** Search results: at most this many routes through one overnight place (best first). */
    maxResultsPerOvernightPlace: z.number().int().positive(),
    /** Search results: at most this many routes with the same overnight places, in any order. */
    maxResultsPerOvernightPair: z.number().int().positive(),
    maxResults: z.number().int().positive(),
    /** Candidates of each route shape (best overnight preference first) that are scored; the rest are dropped. */
    maxScoredPerShape: z.number().int().positive(),
    generatedRouteCacheDays: z.number().int().positive(),
    maxSearchRadiusKm: z.number().positive(),
    searchTimeoutMs: z.number().int().positive(),
    /** Part of searchTimeoutMs kept for scoring and storing: candidate search stops this much earlier. */
    searchFinishReserveMs: z.number().int().nonnegative(),
    /** A search that ran out of time is cached only this long (min), so a cold first run is retried soon. */
    timedOutCacheMinutes: z.number().int().positive(),
    maxNights: z.number().int().nonnegative(),
    /** Parkings considered (nearest first) before the graph reachability check keeps maxStartPoints. */
    startCandidates: z.number().int().positive(),
    /** Point-to-point routes must end at a parking at least this far (straight line) from the start (km). */
    pointToPointMinGapKm: z.number().nonnegative(),
    /** Shortest leg between waypoints of a day loop (0 nights) (km). */
    dayLoopMinLegKm: z.number().nonnegative(),
    /** Beam ranking: preference of overnight types (0–1), higher first. */
    overnightPreference: z.object({
      hut: z.number().min(0).max(1),
      lean_to: z.number().min(0).max(1),
      camp_site: z.number().min(0).max(1),
      wild_camp: z.number().min(0).max(1),
    }),
  }),

  wildCamping: z.object({
    /** Candidates keep this far from protected areas (m): no wild camping in national parks or reserves (SPEC). */
    minDistanceFromProtectedM: z.number().nonnegative(),
    minDistanceFromResidentialM: z.number().nonnegative(),
    preferredMaxDistanceToWaterM: z.number().positive(),
    /** Candidate spots along marked routes are at least this far apart (m). */
    candidateSpacingM: z.number().positive(),
    /** Routes are sampled this often when looking for candidate spots (m). */
    sampleStepM: z.number().positive(),
    /** No candidate this close to a shelter, hut or camp site (sleep there instead) (m). */
    minDistanceFromSitesM: z.number().nonnegative(),
    /** Water farther than this is not looked up for candidates (m). */
    waterSearchM: z.number().positive(),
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
    /** AI route descriptions written per day in total (each route once; guards against crawlers). */
    routeDescriptionsPerDay: z.number().int().nonnegative(),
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
    /** Municipality boundaries (Statistics Finland WFS, CC BY 4.0): places and routes get their municipality from location. */
    municipalities: z.object({
      wfsUrl: z.string().url(),
      layer: z.string().min(1),
      /** Fewer features than this means the download is broken (Finland has ~300 municipalities). */
      minCount: z.number().int().positive(),
    }),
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
    /**
     * Space left around Finland in the first /kartta view (px); the phone bottom
     * sheet's height is added to the bottom. Top clears the layer buttons.
     */
    initialFitPaddingPx: z.object({
      top: z.number().int().nonnegative(),
      right: z.number().int().nonnegative(),
      bottom: z.number().int().nonnegative(),
      left: z.number().int().nonnegative(),
    }),
    minZoom: z.number(),
    maxZoom: z.number(),
    /** Limit of place data and searches (and of panning the home map) [west, south, east, north]. */
    maxBounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    /** Panning limit of /kartta: wide enough that all of Finland fits wide desktop and tall phone screens. */
    panBounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    /** Overnight places (lean-tos, kotas, huts, camp sites) appear from this zoom; nothing below it but routes and parks. */
    overnightMinZoom: z.number().int().positive(),
    /** Other places (campfires, viewpoints, services) appear from this zoom. */
    otherMinZoom: z.number().int().positive(),
    /** Dense places may form clusters below this zoom; from it on each place is an icon. */
    clusterMaxZoom: z.number().int().positive(),
    /** Places closer than this on screen (px) to enough others form a cluster. */
    clusterRadiusPx: z.number().int().positive(),
    /** Smallest group that becomes a cluster (sparse places stay single icons). */
    clusterMinPoints: z.number().int().min(2),
    /** Place names are drawn under the icons from this zoom. */
    labelsMinZoom: z.number(),
    /** Route names are drawn along the lines from this zoom. */
    routeLabelsMinZoom: z.number(),
    /** Marked routes (Lipas and OSM route relations) are drawn from this zoom on (thin lines at small zooms). */
    routesMinZoom: z.number().int().nonnegative(),
    /** National park areas and names are drawn from this zoom on. */
    parksMinZoom: z.number().int().nonnegative(),
    /** National park names are drawn from this zoom on (areas show earlier); keeps names from piling up in the whole-Finland view. */
    parkLabelsMinZoom: z.number().nonnegative(),
    /** Space kept around park names so close ones thin out (px). */
    parkLabelPaddingPx: z.number().nonnegative(),
    /** Park outline simplification tolerance on screen (px). */
    parksSimplifyPx: z.number().positive(),
    /** "Tällä alueella" list: shown from this zoom, at most this many rows, refreshed after the map rests this long. */
    listMinZoom: z.number(),
    listLimit: z.number().int().positive(),
    listDebounceMs: z.number().int().nonnegative(),
    /** Unnamed places are named after the municipality of the nearest Lipas place within this distance. */
    municipalityWithinM: z.number().positive(),
    /** Place card: the nearest official route within this distance is "on the route". */
    cardRouteWithinM: z.number().positive(),
    /** Parks offered as links while the map is zoomed out too far for the list. */
    suggestedParks: z.array(z.object({ name: z.string(), lon: z.number(), lat: z.number() })),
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
    /** Zoom after a place search on the map page (area around a town or park). */
    searchedPlaceZoom: z.number(),
    /** Longest text in that place search. */
    placeSearchMaxChars: z.number().int().positive(),
    /** Padding when fitting search results on the map (px). */
    fitPaddingPx: z.number().int().nonnegative(),
    /** Highest zoom when fitting search results. */
    fitMaxZoom: z.number().positive(),
    /** Categories visible before the visitor changes anything. */
    defaultCategories: z.array(z.enum(placeCategories)),
    /** Home page "Lähelläsi nyt" map: zoom around the visitor and the categories shown. */
    nearbyZoom: z.number(),
    /** Whole-Finland view of that map before location, and the first /kartta view: [west, south, east, north]. */
    finlandBounds: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    nearbyCategories: z.array(z.enum(placeCategories)),
    /** CDN / browser cache lifetimes of tiles, style and glyphs (s). */
    tileCache: z.object({
      browserMaxAgeS: z.number().int().nonnegative(),
      cdnMaxAgeS: z.number().int().nonnegative(),
      staleWhileRevalidateS: z.number().int().nonnegative(),
    }),
  }),

  /** Trip search on the home and map pages (SPEC "Haku ja suodattimet"). */
  search: z.object({
    /** "Distance from me" options: drive time in minutes (radius = time × driving.averageSpeedKmh / driving.straightLineFactor). */
    driveTimesMin: z.array(z.number().int().positive()).min(1),
    /** Drive time used when a place is given without one. */
    defaultDriveTimeMin: z.number().int().positive(),
    /** "3+ nights" builds routes with this many nights. */
    multiNightBuildNights: z.number().int().positive(),
    resultsLimit: z.number().int().positive(),
    /** Routes whose nearest point is within this distance of the searched place are listed before farther ones (km). */
    nearFirstKm: z.number().positive(),
    /** Routes farther than this from the searched place (km) are shown only when there are too few nearer ones, in their own section. */
    farKm: z.number().positive(),
    /** Far routes are shown when fewer nearer routes than this are found. */
    farMinNearResults: z.number().int().nonnegative(),
    /** A generated result is left out when this share of its line runs on a better-ranked generated result. */
    resultSimilarityThreshold: z.number().min(0).max(1),
    /** Distance within which a line counts as running on another (m). */
    resultOverlapBufferM: z.number().positive(),
    /** The route builder first runs over this radius around the place (km), so its own routes are found before the time limit. */
    nearBuildRadiusKm: z.number().positive(),
    /** Official routes of these Lipas route types are offered for multi-day searches. */
    multiDayRouteTypes: z.array(z.string()).min(1),
    /**
     * Official routes whose name matches one of these (Postgres regex, case-insensitive) are winter
     * routes (skating, ski tracks, snowmobile, winter walking) and are left out of non-winter searches.
     */
    winterRouteNamePatterns: z.array(z.string()),
    /** Result geometries sent to the browser are simplified to this tolerance (m). */
    resultGeometrySimplifyM: z.number().nonnegative(),
    /** "Near water" for day trips: share of the route within scoring.nearWaterM of water. */
    dayTripNearWaterShare: z.number().min(0).max(1),
    /** Longest free-text query sent to the AI (characters). */
    queryMaxChars: z.number().int().positive(),
    geocodeCacheDays: z.number().int().positive(),
    /** Geocoder candidates fetched per place name. */
    geocodeCandidates: z.number().int().positive(),
    /** A geocoder candidate this close to the AI's approximate coordinates wins (km). */
    geocodeMatchKm: z.number().positive(),
    /** Step of the minimum-score slider. */
    minScoreStep: z.number().int().positive(),
    /** Browser geolocation request timeout (ms). */
    geolocationTimeoutMs: z.number().int().positive(),
    /** Whole search request (geocoding, route builder, results) should answer within this (ms). */
    requestBudgetMs: z.number().int().positive(),
    /** Part of requestBudgetMs kept for the results query: the route builder is not waited for past it (ms). */
    resultsReserveMs: z.number().int().nonnegative(),
  }),

  /** Route page (/reitit/[slug]). */
  routePage: z.object({
    /** Elevation profile sample spacing (m)… */
    profileStepM: z.number().positive(),
    /** …but at most this many samples per route. */
    profileMaxPoints: z.number().int().positive(),
    /** The profile's vertical axis spans at least this many metres, so flat routes look flat. */
    profileMinSpanM: z.number().positive(),
    /** Official routes without a start parking: nearest parking this close to the start (m). */
    startParkingWithinM: z.number().positive(),
    /** Generated routes: municipality of the nearest place with one, within this distance of the start (km). */
    municipalityWithinKm: z.number().positive(),
    /** Protected areas named in the page header and description. */
    protectedAreasMax: z.number().int().positive(),
    /** AI route description length (SPEC "Reittikuvaus"). */
    descriptionMinWords: z.number().int().positive(),
    descriptionMaxWords: z.number().int().positive(),
  }),

  /** Place page (/kohteet/[id]). */
  places: z.object({
    /** Official routes closer than this are listed as "routes passing by" (m). */
    routesWithinM: z.number().positive(),
    routesLimit: z.number().int().positive(),
  }),

  /** Gear list (SPEC "Varustelista"). */
  gearList: z.object({
    /** FMI forecast is used when the trip starts within this many days; otherwise typical monthly weather. */
    forecastDays: z.number().int().positive(),
    /** Forecast sampling step (h); days are summarised as min/max temperature, rain and wind. */
    forecastStepHours: z.number().int().positive(),
    /** Latest selectable start date (days from today). */
    maxStartDaysAhead: z.number().int().positive(),
    maxAdults: z.number().int().positive(),
    maxChildren: z.number().int().nonnegative(),
    /** Route-specific tips in the list. */
    tipsMin: z.number().int().positive(),
    tipsMax: z.number().int().positive(),
    /** Random bytes in a share token (base64url). */
    shareTokenBytes: z.number().int().min(8),
    /** Target number of list rows (one row = one item for the whole group). */
    itemsDayTrip: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    itemsOvernight: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    /** Output cap for the smart model, reasoning tokens included. */
    maxOutputTokens: z.number().int().positive(),
    /** A child carries own items up to this weight per item; heavier ones go to an adult. */
    childCarryMaxItemG: z.number().int().nonnegative(),
    /** Reasoning effort of the smart model: lower is faster (target under a minute). */
    reasoningEffort: z.enum(["low", "medium", "high"]),
    /** Typical-weather regions by latitude of the route centre: at or above → central, north, Lapland. */
    regionMinLat: z.object({ central: z.number(), north: z.number(), lapland: z.number() }),
    /** East (Savo, Karelia, south Kainuu): centre east of minLon between these latitudes, instead of central/north. */
    regionEast: z.object({ minLon: z.number(), minLat: z.number(), maxLat: z.number() }),
  }),
  home: z.object({
    /** featured_examples.key of the example route and gear list (scripts/home/pick-example.ts). */
    exampleKey: z.string().min(1),
    /**
     * Example plan section: gear rows shown (item keys, in this order). Each
     * row shows its reason from the list (the item note, or "shared"); rows
     * missing from the list are filled with other items that have a note.
     */
    exampleGearKeys: z.array(z.string()),
    /** Number of gear rows in the example plan section. */
    exampleGearRows: z.number().int().positive(),
    /**
     * /suunnittele start view: featured_examples keys of the three example plans,
     * by example chip (scripts/home/pick-example.ts <slug> <date> <key>).
     */
    planExampleKeys: z.object({ koli: z.string().min(1), nuuksio: z.string().min(1), tampere: z.string().min(1) }),
    /** Gear rows (with reasons) on each example plan card. */
    planExampleGearRows: z.number().int().positive(),
    /** "Retkeile Suomessa" list: drive time (min, one of search.driveTimesMin) around a national park's centre. */
    exploreParkDriveTimeMin: z.number().int().positive(),
    /** Same around a region's centre (config/regions.ts may override per region). */
    exploreRegionDriveTimeMin: z.number().int().positive(),
    /** Number of best-scoring official routes listed. */
    exploreTopRoutes: z.number().int().positive(),
    /** Shortest official route (km) in that list, so short walks don't crowd out hikes. */
    exploreMinRouteKm: z.number().nonnegative(),
    /** Lipas route types in that list (multi-use trails include winter cycling routes marked as summer). */
    exploreRouteTypes: z.array(z.string()).min(1),
    /** Route names containing one of these words (case-insensitive) are not routes (e.g. nature reserves) and are left out of that list. */
    exploreExcludeNameWords: z.array(z.string()),
    /** Acronyms written in capitals in route names ("Ukk-reitti" becomes "UKK-reitti"). */
    exploreNameAcronyms: z.array(z.string()),
  }),
  seo: z.object({
    /** Place categories left out of sitemap.xml (all places are listed by default). */
    sitemapExcludeCategories: z.array(z.string()),
    /** Rows per request when listing places for the sitemap (PostgREST max rows). */
    sitemapPageSize: z.number().int().positive(),
  }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
export type AppConfigSection = keyof AppConfig;

export const defaultAppConfig: AppConfig = {
  scoring: {
    weights: { scenery: 0.4, tranquility: 0.3, services: 0.3 },
    bayesK: 5,
    nearWaterM: 200,
    onRoadM: 10,
    settlementCapM: 1000,
    crossingMergeM: 30,
    viewpointWithinM: 300,
    servicesWithinM: 300,
    officialRouteEdgeMatchM: 20,
    distributionMinRouteKm: 2,
    officialRouteMinMatchShare: 0.5,
  },

  difficulty: {
    // easy.minKmPerDay (5) and hard.maxKmPerDay (30) are the route builder's
    // day-distance bounds, confirmed by the owner on 2026-12-07.
    easy: { minKmPerDay: 5, maxKmPerDay: 12, maxAscentPerDay: 300 },
    moderate: { minKmPerDay: 12, maxKmPerDay: 20, maxAscentPerDay: 700 },
    hard: { minKmPerDay: 20, maxKmPerDay: 30, maxAscentPerDay: 1500 },
    winterDistanceMultiplier: 0.7,
    terrain: { moderateUnmarkedShare: 0.1, hardUnmarkedShare: 0.3 },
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
    outAndBackMinReuse: 0.9,
    loopReusePenalty: 4,
    maxLoopReroutes: 150,
    loopRerouteMarginKm: 2,
    officialLoopEndpointM: 200,
    officialOutAndBackMatchM: 50,
    officialLoopGapM: 500,
    officialLoopGapShare: 0.15,
    similarityThreshold: 0.7,
    maxResultsPerOvernightPlace: 2,
    maxResultsPerOvernightPair: 1,
    maxResults: 20,
    maxScoredPerShape: 60,
    generatedRouteCacheDays: 7,
    maxSearchRadiusKm: 50,
    // Under the API role's 8 s statement timeout and the 6 s the request waits
    // (search.requestBudgetMs − resultsReserveMs). Scoring at most maxScoredPerShape
    // per shape + storing takes ≤ 2.5 s (Nuuksio, 20261217000003).
    searchTimeoutMs: 6000,
    searchFinishReserveMs: 2500,
    timedOutCacheMinutes: 30,
    maxNights: 5,
    startCandidates: 150,
    pointToPointMinGapKm: 2,
    dayLoopMinLegKm: 1,
    overnightPreference: { hut: 1, lean_to: 0.8, camp_site: 0.7, wild_camp: 0.4 },
  },

  wildCamping: {
    minDistanceFromProtectedM: 100,
    minDistanceFromResidentialM: 150,
    preferredMaxDistanceToWaterM: 200,
    candidateSpacingM: 1500,
    sampleStepM: 100,
    minDistanceFromSitesM: 500,
    waterSearchM: 1000,
  },

  driving: {
    straightLineFactor: 1.3,
    averageSpeedKmh: 70,
  },

  rateLimits: {
    aiSearchPerDayAnonymous: 20,
    gearListsPerDayAnonymous: 5,
    gearListsPerDayAuthenticated: 20,
    routeDescriptionsPerDay: 500,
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
    municipalities: {
      wfsUrl: "https://geo.stat.fi/geoserver/tilastointialueet/wfs",
      layer: "tilastointialueet:kunta1000k",
      minCount: 250,
    },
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
    initialFitPaddingPx: { top: 64, right: 16, bottom: 16, left: 16 },
    minZoom: 3,
    maxZoom: 17,
    maxBounds: [15.0, 58.5, 36.0, 70.6],
    panBounds: [-12.0, 52.0, 64.0, 74.0],
    overnightMinZoom: 9,
    otherMinZoom: 11,
    clusterMaxZoom: 12,
    clusterRadiusPx: 44,
    clusterMinPoints: 4,
    labelsMinZoom: 13,
    routesMinZoom: 3,
    routeLabelsMinZoom: 12,
    parksMinZoom: 3,
    parkLabelsMinZoom: 7,
    parkLabelPaddingPx: 8,
    parksSimplifyPx: 1,
    listMinZoom: 9,
    listLimit: 40,
    listDebounceMs: 250,
    municipalityWithinM: 15000,
    cardRouteWithinM: 150,
    suggestedParks: [
      { name: "Nuuksion kansallispuisto", lon: 24.49, lat: 60.31 },
      { name: "Kolin kansallispuisto", lon: 29.85, lat: 63.1 },
      { name: "Pallas-Yllästunturin kansallispuisto", lon: 24.1, lat: 68.06 },
      { name: "Urho Kekkosen kansallispuisto", lon: 28.25, lat: 68.2 },
      { name: "Oulangan kansallispuisto", lon: 29.4, lat: 66.37 },
      { name: "Helvetinjärven kansallispuisto", lon: 23.85, lat: 62.03 },
    ],
    routesSimplifyPx: 1,
    dataTileMaxZoom: 13,
    clusterZoomStep: 2,
    backgroundMaxZoom: 14,
    placeZoom: 13,
    searchedPlaceZoom: 11,
    placeSearchMaxChars: 80,
    fitPaddingPx: 48,
    fitMaxZoom: 13,
    defaultCategories: ["lean_to", "kota", "wilderness_hut", "reservable_hut", "camp_site", "day_shelter", "campfire"],
    nearbyZoom: 10,
    finlandBounds: [19.1, 59.7, 31.6, 70.1],
    nearbyCategories: ["lean_to", "kota", "wilderness_hut", "reservable_hut"],
    tileCache: {
      browserMaxAgeS: 3600,
      cdnMaxAgeS: 86400,
      staleWhileRevalidateS: 604800,
    },
  },

  search: {
    driveTimesMin: [30, 60, 120, 180],
    defaultDriveTimeMin: 60,
    multiNightBuildNights: 3,
    resultsLimit: 30,
    nearFirstKm: 10,
    farKm: 40,
    farMinNearResults: 5,
    resultSimilarityThreshold: 0.6,
    resultOverlapBufferM: 25,
    nearBuildRadiusKm: 15,
    multiDayRouteTypes: ["hiking_trail", "nature_trail"],
    winterRouteNamePatterns: [
      "luistelu",
      "hiihto",
      "kelkka",
      "talvi(reitti|polku|kävely|pyöräily|ura|kierros|ulkoilu|kunnossa|retkeily|nen)",
      // a ski track alone ("Aurinkolatu", "Palonurmen latu"), not "reitti / latu"
      "^[^/,]*latu$",
    ],
    resultGeometrySimplifyM: 15,
    dayTripNearWaterShare: 0.5,
    queryMaxChars: 300,
    geocodeCacheDays: 30,
    geocodeCandidates: 20,
    geocodeMatchKm: 30,
    minScoreStep: 5,
    geolocationTimeoutMs: 10000,
    requestBudgetMs: 9000,
    resultsReserveMs: 3000,
  },

  routePage: {
    profileStepM: 100,
    profileMaxPoints: 300,
    profileMinSpanM: 200,
    startParkingWithinM: 1000,
    municipalityWithinKm: 15,
    protectedAreasMax: 3,
    descriptionMinWords: 80,
    descriptionMaxWords: 150,
  },

  places: {
    routesWithinM: 300,
    routesLimit: 10,
  },

  gearList: {
    forecastDays: 10,
    forecastStepHours: 3,
    maxStartDaysAhead: 400,
    maxAdults: 10,
    maxChildren: 8,
    tipsMin: 3,
    tipsMax: 5,
    shareTokenBytes: 12,
    itemsDayTrip: [15, 22],
    itemsOvernight: [25, 32],
    maxOutputTokens: 12000,
    childCarryMaxItemG: 300,
    reasoningEffort: "low",
    regionMinLat: { central: 61.8, north: 63.8, lapland: 65.8 },
    regionEast: { minLon: 27.5, minLat: 61.8, maxLat: 64.3 },
  },

  home: {
    exampleKey: "home",
    exampleGearKeys: ["sleeping_bag", "mosquito_net", "water_treatment", "water_container", "stove"],
    exampleGearRows: 5,
    planExampleKeys: { koli: "home", nuuksio: "plan-nuuksio", tampere: "plan-tampere" },
    planExampleGearRows: 3,
    exploreParkDriveTimeMin: 60,
    exploreRegionDriveTimeMin: 120,
    exploreTopRoutes: 18,
    exploreMinRouteKm: 5,
    exploreRouteTypes: ["hiking_trail", "nature_trail"],
    exploreExcludeNameWords: ["luonnonsuojelualue", "kansallispuisto", "suojelualue"],
    exploreNameAcronyms: ["UKK"],
  },

  seo: {
    sitemapExcludeCategories: ["parking"],
    sitemapPageSize: 1000,
  },
};
