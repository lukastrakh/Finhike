"""Weekly import (SPEC.md, "Datalähteet, tuonti ja päivitys").

  npx tsx scripts/import/print-config.ts > data/import/config.json
  .venv/bin/python -I scripts/import/run.py --pbf data/osm/finland-latest.osm.pbf

Environment: DATABASE_URL, MML_API_KEY. Steps:
 1. Lipas places and marked routes, SYKE protected areas (downloaded fresh).
 2. OSM extract: places, route=hiking|foot ways, path network, water.
 3. Guard: abort if a source shrank suspiciously (import.minSourceRatio).
 4. Merge duplicate places (Lipas wins), read roads/buildings/residential
    areas near the routes, pick wild-camp candidates, build the routing
    graph, filter services to those near routes, derive water/protection/parking.
 5. Elevation (MML), per-edge shares and tranquility numbers; write
    everything in one transaction.
 6. Municipality boundaries are loaded first; places and routes get their
    municipality from location (public.update_municipalities), Lipas value as fallback.
    Refresh the route score distribution (official routes) and drop expired
    generated routes.
 7. Log the run to import_runs (also on failure).
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # sibling modules (python -I drops the script dir)

import numpy as np  # noqa: E402
import shapely  # noqa: E402
from shapely import STRtree  # noqa: E402

import context  # noqa: E402
import db  # noqa: E402
import elevation  # noqa: E402
import graph  # noqa: E402
import lipas  # noqa: E402
import municipalities  # noqa: E402
import osm  # noqa: E402
import places as places_mod  # noqa: E402
import syke  # noqa: E402
from common import TO_3067, TO_4326, clean_place_name, log, proj  # noqa: E402


def ewkt(g) -> str:
    return "SRID=4326;" + shapely.to_wkt(g, rounding_precision=7, trim=True)


def as_multipolygon(g):
    polys = [x for x in getattr(g, "geoms", [g]) if x.geom_type == "Polygon"]
    polys += [p for x in getattr(g, "geoms", [g]) if x.geom_type == "MultiPolygon" for p in x.geoms]
    return shapely.MultiPolygon(polys) if polys else None


def guard(current: dict, previous: dict, ratio: float) -> list[str]:
    problems = []
    for k, n in current.items():
        prev = previous.get(k) or 0
        if prev and n < prev * ratio:
            problems.append(f"{k}: {n} now vs {prev} active before (< {ratio:.0%})")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pbf", type=Path, default=Path("data/osm/finland-latest.osm.pbf"))
    ap.add_argument("--work", type=Path, default=Path("data/import"))
    ap.add_argument("--config", type=Path, default=Path("data/import/config.json"))
    ap.add_argument("--dem-cache", type=Path, default=Path("data/dem-cache"))
    ap.add_argument("--reuse-downloads", action="store_true", help="keep Lipas/SYKE files from an earlier run")
    ap.add_argument("--dry-run", action="store_true", help="build everything but write nothing")
    args = ap.parse_args()

    url = os.environ["DATABASE_URL"]
    mml_key = os.environ["MML_API_KEY"]
    cfg = json.loads(args.config.read_text())
    app, pt = cfg["app"], cfg["placeTypes"]
    imp = app["import"]

    dl = args.work / "downloads"
    if dl.exists() and not args.reuse_downloads:
        shutil.rmtree(dl)
    dl.mkdir(parents=True, exist_ok=True)
    args.dem_cache.mkdir(parents=True, exist_ok=True)

    run_id = None if args.dry_run else db.start_run(url)
    stats: dict = {}
    warnings: list = []
    try:
        # 1. Lipas + SYKE
        lipas_places = lipas.places(pt["lipasPlaceTypes"], dl)
        lipas_routes = lipas.routes(pt["lipasRouteTypes"], dl)
        areas = syke.protected_areas(pt["sykeProtectedAreaLayers"], pt["protectedAreaKinds"], dl)
        overnight = set(pt["overnightCategories"])
        lipas_sites = [(p["lon"], p["lat"]) for p in lipas_places if p["category"] in overnight]

        # 2. OSM
        o = osm.read(args.pbf, args.work, cfg, lipas_sites)

        conn = db.connect(url)
        if not args.dry_run:
            stats["municipalities"] = municipalities.load(conn, cfg)  # before places are written
        stats["sources"] = {"lipas_places": len(lipas_places), "lipas_routes": len(lipas_routes),
                            "protected_areas": len(areas), "osm_places_raw": len(o.places),
                            "osm_route_ways": len(o.route_lines)}

        # 4. Places and graph
        for rec in lipas_places + o.places:
            rec["name"] = clean_place_name(rec["name"], pt["placeNameCategoryWords"])
            if rec["category"] in pt["nearRouteOnlyCategories"] and rec["name"] and \
                    re.search(pt["signTextNamePattern"], rec["name"].lower()):
                rec["name"] = None  # sign text, not a place name (V30)
        merged = places_mod.merge_duplicates(lipas_places + o.places, pt["duplicateGroups"],
                                             imp["duplicateMergeDistanceM"])
        sites = [p for p in merged if p["category"] in overnight]
        parkings = [p for p in merged if p["category"] == "parking"]
        route_order = [r["routeType"] for r in pt["lipasRouteTypes"]]
        water = places_mod.water_chunks(o.water_wkb, o.coast, imp["minWaterAreaM2"], imp["simplifyM"]["protectedAreas"])
        protected_3067 = [a["geom"] for a in areas]

        # Surroundings of the marked routes: tranquility and wild camping.
        wc = app["wildCamping"]
        route_lines_ll = list(o.route_lines) + [np.asarray(c) for r in lipas_routes for c in r["lines"]]
        ctx = context.read(args.pbf, args.work, route_lines_ll, pt["osmRoadHighways"],
                           max(app["scoring"]["settlementCapM"], wc["minDistanceFromResidentialM"]))
        route_lines_3067 = list(proj(np.array([shapely.LineString(c) for c in route_lines_ll]), TO_3067))
        wild = context.wild_camp_candidates(route_lines_3067, ctx, water, protected_3067,
                                            list(places_mod.points_3067(sites)), wc)

        gr = graph.build(o.route_lines, lipas_routes, route_order, [(p["lon"], p["lat"]) for p in sites],
                         [(p["lon"], p["lat"]) for p in parkings], o.paths, cfg, [c["pt"] for c in wild])
        stats["graph"] = gr["stats"]
        for k, (v, d) in gr["site_vertices"].items():
            sites[k]["vertex_id"], sites[k]["vertex_distance_m"] = v, round(d, 1)
        for k, (v, d) in gr["park_vertices"].items():
            parkings[k]["vertex_id"], parkings[k]["vertex_distance_m"] = v, round(d, 1)

        anchors = gr["lines_3067"] + list(places_mod.points_3067(sites))
        merged = places_mod.filter_near(merged, set(pt["nearRouteOnlyCategories"]), anchors,
                                        imp["serviceMaxDistanceM"])
        places_mod.derive(merged, water, protected_3067, cfg)
        cats: dict = {}
        for p in merged:
            cats[p["category"]] = cats.get(p["category"], 0) + 1
        stats["places"] = {"total": len(merged), "by_category": cats,
                           "overnight_joined_to_graph": len(gr["site_vertices"]), "overnight_total": len(sites)}

        # 5. Edges: simplify, hash, elevation, shares
        edges = gr["edges"]
        for e in edges:
            line = shapely.LineString(e["coords"])
            e["length_m"] = round(line.length, 1)
            e["wkt"] = ewkt(proj(line.simplify(imp["simplifyM"]["graph"]), TO_4326))
            e["geom_hash"] = hashlib.sha1(e["wkt"].encode()).hexdigest()
        reuse = db.load_reuse(conn)
        dem = elevation.Dem(mml_key, args.dem_cache, imp["elevationSampleM"])
        stats["elevation"] = elevation.compute(edges, reuse, dem, imp["elevationSampleM"], imp["ascentThresholdM"])

        counts = [len(e["_samples"][0]) for e in edges]
        xs = np.concatenate([e["_samples"][0] for e in edges])
        ys = np.concatenate([e["_samples"][1] for e in edges])
        sample_pts = shapely.points(np.column_stack([xs, ys]))
        owner = np.repeat(np.arange(len(edges)), counts)
        near_w = np.zeros(len(xs), dtype=bool)
        if water:
            near_w[np.unique(STRtree(water).query(sample_pts, predicate="dwithin",
                                                  distance=app["scoring"]["nearWaterM"])[0])] = True
        in_p = np.zeros(len(xs), dtype=bool)
        if protected_3067:
            in_p[np.unique(STRtree(protected_3067).query(sample_pts, predicate="intersects")[0])] = True
        w_share = np.bincount(owner, weights=near_w, minlength=len(edges)) / np.maximum(counts, 1)
        p_share = np.bincount(owner, weights=in_p, minlength=len(edges)) / np.maximum(counts, 1)

        stats["context"] = context.edge_metrics(edges, ctx, app["scoring"]["onRoadM"], app["scoring"]["settlementCapM"],
                                                app["scoring"]["crossingMergeM"])

        wild_rows, seen_v = [], set()
        for k, (v, _d) in gr["extra_vertices"].items():
            if v in seen_v:
                continue
            seen_v.add(v)
            lon, lat = TO_4326.transform(*gr["vertices"][v])
            wild_rows.append((v, f"SRID=4326;POINT({lon:.7f} {lat:.7f})", wild[k]["near_water_m"]))
        stats["wild_camp_spots"] = len(wild_rows)

        vertex_rows = []
        for vid, (x, y) in gr["vertices"].items():
            lon, lat = TO_4326.transform(x, y)
            vertex_rows.append((vid, f"SRID=4326;POINT({lon:.7f} {lat:.7f})"))
        edge_rows = [(i + 1, e["source_vertex"], e["target_vertex"], e["wkt"], e["length_m"], e["ascent_m"],
                      e["descent_m"], e["elevation_m"], e["terrain_class"], e["source"],
                      round(float(w_share[i]), 3), round(float(p_share[i]), 3), e["road_share"], e["settlement_m"],
                      e["road_crossings"], e["geom_hash"])
                     for i, e in enumerate(edges)]

        for r in lipas_routes:
            ml = proj(shapely.MultiLineString(r["lines"]), TO_3067)
            r["length_m"] = round(ml.length, 1)
            r["ewkt"] = ewkt(proj(ml.simplify(imp["simplifyM"]["officialRoutes"]), TO_4326))
        # OSM route relations for the map route layer (name from OSM; length from our own geometry).
        osm_route_rows = []
        for rid, rel in o.route_relations.items():
            parts = [o.route_way_coords[w] for w in rel["ways"] if w in o.route_way_coords]
            if not parts:
                continue
            ml = proj(shapely.MultiLineString(parts), TO_3067)
            simple = proj(ml.simplify(imp["simplifyM"]["officialRoutes"]), TO_4326)
            if simple.geom_type == "LineString":
                simple = shapely.MultiLineString([simple])
            if simple.is_empty:
                continue
            osm_route_rows.append((rid, rel["name"], rel["route"], ewkt(simple), round(ml.length, 1)))
        stats["osm_routes"] = len(osm_route_rows)

        prot_rows = []
        for a in areas:
            g = as_multipolygon(shapely.make_valid(a["geom"].simplify(imp["simplifyM"]["protectedAreas"])))
            if g is not None and not g.is_empty:
                prot_rows.append(a | {"ewkt": ewkt(proj(g, TO_4326))})

        # 3. Guard against a broken source wiping data (compared with the last import).
        current = {
            "lipas_places": sum(any(r.startswith("lipas:") for r in p["refs"]) for p in merged),
            "osm_places": sum(any(r.startswith("osm:") for r in p["refs"]) for p in merged),
            "official_routes": len(lipas_routes), "protected_areas": len(prot_rows), "path_edges": len(edge_rows),
            "osm_routes": len(osm_route_rows),
        }
        problems = guard(current, db.previous_counts(conn), imp["minSourceRatio"])
        if problems:
            raise RuntimeError("source sanity check failed, nothing written: " + "; ".join(problems))

        if args.dry_run:
            log(f"dry run, nothing written: {json.dumps(stats, ensure_ascii=False)}")
            return 0
        stats["changes"] = db.write_all(conn, merged, lipas_routes, prot_rows, vertex_rows, edge_rows, wild_rows,
                                        osm_route_rows)
        with conn.transaction():
            stats["municipality_labels"] = conn.execute("select public.update_municipalities()").fetchone()[0]
        conn.close()
        stats["scores"] = db.refresh_scores(url, app)
        log(f"scores: {stats['scores']}")

        size = db.db_size_mb(url)
        status = "succeeded"
        if size >= imp["dbSizeLimitMb"]:
            status = "failed"
            warnings.append({"level": "error", "message": f"database size {size} MB ≥ limit {imp['dbSizeLimitMb']} MB"})
        elif size >= imp["dbSizeWarningMb"]:
            warnings.append({"level": "warning", "message": f"database size {size} MB ≥ {imp['dbSizeWarningMb']} MB"})
        db.finish_run(url, run_id, status, stats, warnings, size)
        log(f"import {status}, database {size} MB: {json.dumps(stats, ensure_ascii=False)}")
        return 0 if status == "succeeded" else 1
    except Exception as e:  # noqa: BLE001 - logged to import_runs, then re-raised as exit code
        traceback.print_exc()
        if run_id is not None:
            db.finish_run(url, run_id, "failed", stats,
                          warnings + [{"level": "error", "message": f"{type(e).__name__}: {e}"[:2000]}], None)
        return 1


if __name__ == "__main__":
    sys.exit(main())
