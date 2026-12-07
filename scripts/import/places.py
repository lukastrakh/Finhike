"""Place merging (Lipas wins), filtering and derived attributes. EPSG:3067 inside."""

import numpy as np
import shapely
from shapely import STRtree

from common import TO_3067, log, proj

CHUNK_VERTICES = 200  # split long water boundaries so the spatial index stays useful


def points_3067(records: list[dict]) -> np.ndarray:
    return proj(shapely.points(np.array([[r["lon"], r["lat"]] for r in records])), TO_3067)


def merge_duplicates(records: list[dict], groups: dict[str, str], dist_m: float) -> list[dict]:
    """Same group and closer than dist_m → one place. Lipas records are anchors first."""
    records = sorted(records, key=lambda r: (r["source"] != "lipas", r["key"]))
    pts = shapely.get_coordinates(points_3067(records))
    grid: dict[tuple, list[int]] = {}
    anchors: list[dict] = []
    merged_count = 0
    for r, (x, y) in zip(records, pts):
        grp = groups[r["category"]]
        cx, cy = int(x // dist_m), int(y // dist_m)
        hit = None
        best = dist_m
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for ai in grid.get((grp, cx + dx, cy + dy), []):
                    d = float(np.hypot(anchors[ai]["_x"] - x, anchors[ai]["_y"] - y))
                    if d < best:
                        hit, best = ai, d
        if hit is None:
            a = dict(r, refs=[r["key"]], _x=x, _y=y)
            grid.setdefault((grp, cx, cy), []).append(len(anchors))
            anchors.append(a)
        else:
            a = anchors[hit]
            a["refs"].append(r["key"])
            a["name"] = a["name"] or r["name"]
            a["description"] = a["description"] or r["description"]
            for k, v in r["attributes"].items():
                a["attributes"].setdefault(k, v)
            merged_count += 1
    log(f"places: {len(records)} source records → {len(anchors)} places ({merged_count} merged duplicates)")
    return anchors


def filter_near(places: list[dict], categories: set, anchors_3067: list, max_m: float) -> list[dict]:
    """Drop places of `categories` farther than max_m from all anchor geometries."""
    tree = STRtree(anchors_3067)
    pts = points_3067(places)
    near = set(tree.query(pts, predicate="dwithin", distance=max_m)[0].tolist())
    out = [p for i, p in enumerate(places) if p["category"] not in categories or i in near]
    log(f"places: kept {len(out)}/{len(places)} after near-route filter for {sorted(categories)}")
    return out


def water_chunks(water_wkb: list[bytes], coast: list[np.ndarray], min_area: float, simplify_m: float) -> list:
    polys = proj(shapely.from_wkb(np.array(water_wkb, dtype=object)), TO_3067) if water_wkb else np.array([])
    polys = polys[shapely.area(polys) >= min_area] if len(polys) else polys
    lines = list(shapely.boundary(polys)) if len(polys) else []
    if coast:
        lines += list(proj(np.array([shapely.LineString(c) for c in coast]), TO_3067))
    chunks = []
    for g in lines:
        for part in getattr(g, "geoms", [g]):
            c = shapely.get_coordinates(part.simplify(simplify_m))
            for k in range(0, len(c) - 1, CHUNK_VERTICES):
                seg = c[k:k + CHUNK_VERTICES + 1]
                if len(seg) >= 2:
                    chunks.append(shapely.LineString(seg))
    log(f"water: {len(polys)} areas ≥ {min_area:.0f} m², {len(coast)} coastline ways → {len(chunks)} boundary chunks")
    return chunks


def derive(places: list[dict], water: list, protected: list, cfg: dict) -> None:
    max_d = cfg["app"]["import"]["maxDerivedDistanceM"]
    pts = points_3067(places)
    if water:
        wi, wd = STRtree(water).query_nearest(pts, max_distance=max_d, return_distance=True, all_matches=False)
        nearest = dict(zip(wi[0].tolist(), wd.tolist()))
    else:
        nearest = {}
    inside = set(STRtree(protected).query(pts, predicate="intersects")[0].tolist()) if protected else set()
    park_idx = [i for i, p in enumerate(places) if p["category"] == "parking"]
    park_near = {}
    if park_idx:
        ptree = STRtree(pts[park_idx])
        idx, dist = ptree.query_nearest(pts, max_distance=max_d, return_distance=True, all_matches=False,
                                        exclusive=True)
        park_near = {int(a): (park_idx[int(b)], float(d)) for (a, b), d in zip(idx.T, dist)}
    for i, p in enumerate(places):
        p["near_water_m"] = round(nearest[i], 1) if i in nearest else None
        p["in_protected_area"] = i in inside
        if p["category"] != "parking" and i in park_near:
            p["nearest_parking_idx"], p["nearest_parking_m"] = park_near[i][0], round(park_near[i][1], 1)
        else:
            p["nearest_parking_idx"], p["nearest_parking_m"] = None, None
