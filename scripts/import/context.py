"""Surroundings of the marked routes: roads, buildings and residential areas.

Used for the tranquility subscore (SPEC "Pisteytys": share off roads,
distance from settlement, road crossings) and for wild-camping candidates
(SPEC "Reittien kokoamisalgoritmi": ≥ wildCamping.minDistanceFromResidentialM
from buildings and residential areas, not in protected areas, preferably near
water). Nothing here is stored as such: only per-edge numbers and the chosen
candidate points end up in the database.

Two osmium tags-filter runs keep the passes cheap: roads + buildings (ways,
first node location is enough for a building) and residential areas
(multipolygon assembly, a few thousand polygons).
"""

import subprocess
from pathlib import Path

import numpy as np
import osmium
import shapely
from shapely import STRtree

from common import TO_3067, log, proj
from osm import cell, cells_around


class RoadsAndBuildings(osmium.SimpleHandler):
    def __init__(self, road_highways: set, need_cells: set):
        super().__init__()
        self.road_highways = road_highways
        self.need_cells = need_cells
        self.roads: list[np.ndarray] = []
        self.buildings: list[tuple[float, float]] = []

    def way(self, w):
        tags = w.tags
        if tags.get("highway") in self.road_highways:
            coords = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if len(coords) >= 2 and any(cell(lon, lat) in self.need_cells for lon, lat in coords[:: max(1, len(coords) // 8)]):
                self.roads.append(np.array(coords))
        elif "building" in tags and tags.get("building") != "no":
            n = w.nodes[0]
            if n.location.valid() and cell(n.lon, n.lat) in self.need_cells:
                self.buildings.append((n.lon, n.lat))


class Residential(osmium.SimpleHandler):
    def __init__(self, need_cells: set):
        super().__init__()
        self.need_cells = need_cells
        self.wkb = osmium.geom.WKBFactory()
        self.areas: list[bytes] = []

    def area(self, a):
        if a.tags.get("landuse") != "residential":
            return
        try:
            wkb = self.wkb.create_multipolygon(a)
        except Exception:  # noqa: BLE001 - broken multipolygons are skipped
            return
        c = shapely.from_wkb(wkb).representative_point()
        if cell(c.x, c.y) in self.need_cells:
            self.areas.append(wkb)


def read(pbf: Path, work: Path, route_lines_ll: list, road_highways: list[str], radius_m: float) -> dict:
    """route_lines_ll: lon/lat arrays of all marked route lines (decides where to keep data)."""
    pts = [tuple(p) for line in route_lines_ll for p in line[:: max(1, len(line) // 50)]]
    pts += [tuple(line[-1]) for line in route_lines_ll]
    need = cells_around(pts, int(np.ceil(radius_m / 700)) + 1)

    roads_file = work / "osm-roads-buildings.osm.pbf"
    res_file = work / "osm-residential.osm.pbf"
    subprocess.run(["osmium", "tags-filter", str(pbf), "w/highway=" + ",".join(sorted(road_highways)), "w/building",
                    "-O", "-o", str(roads_file)], check=True)
    subprocess.run(["osmium", "tags-filter", str(pbf), "wr/landuse=residential", "-O", "-o", str(res_file)], check=True)

    rb = RoadsAndBuildings(set(road_highways), need)
    rb.apply_file(str(roads_file), locations=True)
    rs = Residential(need)
    rs.apply_file(str(res_file), locations=True)
    log(f"context: {len(rb.roads)} road ways, {len(rb.buildings)} buildings, {len(rs.areas)} residential areas "
        f"near marked routes")

    roads = list(proj(np.array([shapely.LineString(c) for c in rb.roads]), TO_3067)) if rb.roads else []
    settlement = list(proj(shapely.points(np.array(rb.buildings)), TO_3067)) if rb.buildings else []
    if rs.areas:
        settlement += list(proj(shapely.from_wkb(np.array(rs.areas, dtype=object)), TO_3067))
    return {"roads": roads, "settlement": settlement}


def nearest_distance(tree: STRtree | None, pts: np.ndarray, cap: float) -> np.ndarray:
    """Distance from each point to the nearest tree geometry, capped."""
    out = np.full(len(pts), cap, dtype=np.float64)
    if tree is None or len(pts) == 0:
        return out
    idx, dist = tree.query_nearest(pts, max_distance=cap, return_distance=True, all_matches=False)
    out[idx[0]] = np.minimum(dist, cap)
    return out


def edge_metrics(edges: list[dict], ctx: dict, on_road_m: float, settlement_cap_m: float,
                 crossing_merge_m: float) -> dict:
    """
    Sets road_share, settlement_m (mean distance of edge samples to buildings /
    residential areas, capped) and road_crossings on each edge. Uses the
    elevation samples (e["_samples"], EPSG:3067).
    """
    road_tree = STRtree(ctx["roads"]) if ctx["roads"] else None
    settle_tree = STRtree(ctx["settlement"]) if ctx["settlement"] else None
    counts = [len(e["_samples"][0]) for e in edges]
    xs = np.concatenate([e["_samples"][0] for e in edges])
    ys = np.concatenate([e["_samples"][1] for e in edges])
    pts = shapely.points(np.column_stack([xs, ys]))
    owner = np.repeat(np.arange(len(edges)), counts)

    on_road = np.zeros(len(pts), dtype=bool)
    if road_tree is not None:
        on_road[np.unique(road_tree.query(pts, predicate="dwithin", distance=on_road_m)[0])] = True
    settle = nearest_distance(settle_tree, pts, settlement_cap_m)
    n = np.maximum(counts, 1)
    road_share = np.bincount(owner, weights=on_road, minlength=len(edges)) / n
    settle_mean = np.bincount(owner, weights=settle, minlength=len(edges)) / n

    crossings = np.zeros(len(edges), dtype=np.int32)
    if road_tree is not None:
        lines = [shapely.LineString(e["coords"]) for e in edges]
        li, ri = road_tree.query(lines, predicate="crosses")
        hits: dict[int, list] = {}
        for a, b in zip(li.tolist(), ri.tolist()):
            inter = lines[a].intersection(ctx["roads"][b])
            for g in getattr(inter, "geoms", [inter]):
                if g.geom_type == "Point":
                    hits.setdefault(a, []).append(g)
        for a, ps in hits.items():
            kept: list = []
            for p in ps:  # one crossing per junction, not one per road way meeting there
                if all(p.distance(k) > crossing_merge_m for k in kept):
                    kept.append(p)
            crossings[a] = len(kept)

    for i, e in enumerate(edges):
        e["road_share"] = round(float(road_share[i]), 3)
        e["settlement_m"] = round(float(settle_mean[i]), 1)
        e["road_crossings"] = int(crossings[i])
    stats = {"on_road_km": round(float(np.sum(road_share * [e["length_m"] for e in edges])) / 1000),
             "road_crossings": int(crossings.sum())}
    log(f"context: edge metrics {stats}")
    return stats


def wild_camp_candidates(route_lines_3067: list, ctx: dict, water: list, protected: list, site_pts: list,
                         wc: dict) -> list:
    """
    Points along marked routes where wild camping is plausible (SPEC rules):
    not in or within minDistanceFromProtectedM of a protected area, at least minDistanceFromResidentialM from
    buildings and residential areas, at least minDistanceFromSitesM from an
    overnight place, and spaced candidateSpacingM apart. Points close to water
    win when several are possible in the same stretch. Returns
    [{"pt": Point(3067), "near_water_m": float | None}].
    """
    step = wc["sampleStepM"]
    samples = []
    for line in route_lines_3067:
        n = int(line.length // step)
        if n >= 1:
            samples.extend(shapely.line_interpolate_point(line, np.arange(1, n + 1) * step).tolist())
    if not samples:
        return []
    pts = np.array(samples)
    ok = np.ones(len(pts), dtype=bool)
    settle_tree = STRtree(ctx["settlement"]) if ctx["settlement"] else None
    if settle_tree is not None:
        ok[np.unique(settle_tree.query(pts, predicate="dwithin", distance=wc["minDistanceFromResidentialM"])[0])] = False
    if protected:
        # A margin, not just "outside": the stored spot is the graph vertex (snapped
        # a few metres) and stored protected areas are simplified.
        ok[np.unique(STRtree(protected).query(pts, predicate="dwithin",
                                              distance=wc["minDistanceFromProtectedM"])[0])] = False
    if site_pts:
        ok[np.unique(STRtree(site_pts).query(pts, predicate="dwithin", distance=wc["minDistanceFromSitesM"])[0])] = False
    pts = pts[ok]
    if len(pts) == 0:
        return []

    cap = wc["waterSearchM"]
    water_d = nearest_distance(STRtree(water) if water else None, pts, cap)
    order = np.argsort(water_d, kind="stable")
    spacing = wc["candidateSpacingM"]
    grid: dict[tuple[int, int], list[int]] = {}
    xy = shapely.get_coordinates(pts)
    chosen: list[int] = []
    for i in order.tolist():
        x, y = xy[i]
        cx, cy = int(x // spacing), int(y // spacing)
        if any(np.hypot(xy[j][0] - x, xy[j][1] - y) < spacing
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for j in grid.get((cx + dx, cy + dy), [])):
            continue
        grid.setdefault((cx, cy), []).append(i)
        chosen.append(i)
    out = [{"pt": pts[i], "near_water_m": round(float(water_d[i]), 1) if water_d[i] < cap else None} for i in chosen]
    near = sum(1 for c in out if c["near_water_m"] is not None and c["near_water_m"] <= wc["preferredMaxDistanceToWaterM"])
    log(f"context: {len(samples)} route samples, {int(ok.sum())} allowed → {len(out)} wild-camp candidates "
        f"({near} within {wc['preferredMaxDistanceToWaterM']} m of water)")
    return out
