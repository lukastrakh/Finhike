"""Build the marked-route routing graph (SPEC.md, "Reitityskokeen tulokset").

The graph contains only marked hiking/outdoor routes plus short connector
paths from those routes to overnight sites:

  * OSM: every member way of route=hiking|foot relations, whatever its highway tag.
  * Lipas: route lines of types 4405 retkeilyreitti, 4404 luontopolku,
    4406 monikayttoreitti and 4403 kavelyreitti. Parts that duplicate an
    already accepted line (within DEDUP_M) are dropped.
  * Gaps: a dangling line end within SNAP_M of another line gets a short link.
  * Connectors: each overnight site (OSM lean_to/basic_hut/wilderness_hut/
    camp_site, Lipas 301/302/202) that is not on a route gets the shortest
    path through the OSM path network (out-paths/edges.csv from
    extract_edges.py) to the route network, at most CONNECTOR_MAX_M long.
    Sites very close to a route get a straight link.

Everything is noded at intersections, degree-2 chains of the same class are
merged, and the result is written as CSV for load.sql.

Usage (from the repo root):
  .venv/bin/python -I scripts/experiments/routing/build_marked_graph.py \
      data/osm/hiking-routes.osm.pbf data/lipas data/osm/out-paths data/routing-marked

data/osm/hiking-routes.osm.pbf comes from:
  osmium tags-filter data/osm/finland-latest.osm.pbf r/route=hiking,foot -o data/osm/hiking-routes.osm.pbf
"""

import csv
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import networkx as nx
import numpy as np
import osmium
import shapely
import shapely.ops
from pyproj import Transformer
from shapely import LineString, Point, STRtree

# Experiment parameters. The import pipeline (phase 1, step 3) reads these
# from config/app-config.ts (routing.connectorMaxM etc.).
CONNECTOR_MAX_M = float(__import__("os").environ.get("CONNECTOR_MAX_M", "500"))  # max connector length from route to overnight site
DIRECT_LINK_M = 30.0  # site this close to a route: straight link
STRAIGHT_FALLBACK_M = 100.0  # no path found: straight link if at most this far
PATH_START_M = 75.0  # path-network nodes this close to a site can start a connector
PATH_END_M = 15.0  # a path node this close to a route ends a connector
SNAP_M = 25.0  # close gaps between dangling line ends and other lines
DEDUP_M = 15.0  # Lipas parts this close to an accepted line are duplicates
MIN_PART_M = 50.0  # drop shorter leftover parts after de-duplication
SITE_DEDUP_M = 50.0  # Lipas site this close to an OSM site is the same site
MIN_COMPONENT_M = 200.0  # drop smaller isolated pieces
PARKING_SNAP_M = 300.0  # parking this close to a route gets a start vertex on it (routing.maxSnapM)
SPLIT_MIN_GAP_M = 50.0  # no new start vertex closer than this to another vertex
SIMPLIFY_M = 2.0  # geometry simplification tolerance (endpoints kept)

LIPAS_ROUTE_LAYERS = [
    "lipas_4405_retkeilyreitti",
    "lipas_4404_luontopolku",
    "lipas_4406_monikayttoreitti",
    "lipas_4403_kavelyreitti",
]
LIPAS_SITE_LAYERS = {
    "lipas_301_laavu_kota_kammi": "lean_to",
    "lipas_302_tupa": "wilderness_hut",
    "lipas_202_telttailu_ja_leiriytyminen": "camp_site",
}
OSM_SITE_KINDS = {"lean_to", "basic_hut", "wilderness_hut", "camp_site"}

TO_3067 = Transformer.from_crs(4326, 3067, always_xy=True)
TO_4326 = Transformer.from_crs(3067, 4326, always_xy=True)


def proj(geoms, t):
    return shapely.transform(geoms, lambda xy: np.column_stack(t.transform(xy[:, 0], xy[:, 1])))


def log(msg: str, t0=[time.time()]):
    print(f"[{time.time() - t0[0]:7.1f}s] {msg}", flush=True)


# --- OSM route relations -------------------------------------------------

class RelationHandler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.way_ids: set[int] = set()

    def relation(self, r):
        if r.tags.get("type") == "route" and r.tags.get("route") in ("hiking", "foot"):
            for m in r.members:
                if m.type == "w" and m.role not in ("platform", "guidepost", "information"):
                    self.way_ids.add(m.ref)


class WayHandler(osmium.SimpleHandler):
    def __init__(self, way_ids: set[int]):
        super().__init__()
        self.way_ids = way_ids
        self.lines: list[list[tuple[float, float]]] = []

    def way(self, w):
        if w.id not in self.way_ids:
            return
        coords = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if len(coords) >= 2:
            self.lines.append(coords)


def osm_route_lines(pbf: str) -> np.ndarray:
    rh = RelationHandler()
    rh.apply_file(pbf)
    wh = WayHandler(rh.way_ids)
    wh.apply_file(pbf, locations=True)
    log(f"OSM: {len(rh.way_ids)} member ways in route relations, {len(wh.lines)} with geometry")
    return proj(np.array([LineString(c) for c in wh.lines]), TO_3067)


# --- Lipas ---------------------------------------------------------------

def explode_lines(g) -> list:
    if g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    if hasattr(g, "geoms"):
        out = []
        for x in g.geoms:
            out.extend(explode_lines(x))
        return out
    return []


def lipas_route_lines(lipas_dir: Path, accepted: list) -> list:
    out = []
    for layer in LIPAS_ROUTE_LAYERS:
        feats = json.load(open(lipas_dir / f"{layer}.geojson"))["features"]
        lines = [shapely.geometry.shape(f["geometry"]) for f in feats if f.get("geometry")]
        lines = proj(np.array([l for l in lines if l.geom_type == "LineString" and len(l.coords) >= 2]), TO_3067)
        base = accepted + out
        tree = STRtree(base)
        kept_m = total_m = 0.0
        layer_out = []
        for line in lines:
            total_m += line.length
            near = tree.query(line, predicate="dwithin", distance=DEDUP_M)
            if len(near):
                cover = shapely.union_all([base[i] for i in near]).buffer(DEDUP_M)
                rest = line.difference(cover)
            else:
                rest = line
            for part in explode_lines(shapely.line_merge(rest) if not rest.is_empty else rest):
                if part.length >= MIN_PART_M:
                    layer_out.append(part)
                    kept_m += part.length
        out.extend(layer_out)
        log(f"Lipas {layer}: {len(lines)} lines, {total_m / 1000:.0f} km, new after de-dup {kept_m / 1000:.0f} km")
    return out


# --- Sites ---------------------------------------------------------------

def load_sites(points_csv: Path, lipas_dir: Path):
    sites, parkings = [], []
    with open(points_csv) as f:
        for pid, kind, name, lon, lat in csv.reader(f):
            rec = (pid, kind, name, float(lon), float(lat))
            if kind in OSM_SITE_KINDS:
                sites.append(rec)
            elif kind == "parking":
                parkings.append(rec)
    osm_pts = proj(np.array([Point(s[3], s[4]) for s in sites]), TO_3067)
    tree = STRtree(osm_pts)
    added = 0
    for layer, kind in LIPAS_SITE_LAYERS.items():
        for f in json.load(open(lipas_dir / f"{layer}.geojson"))["features"]:
            g = f.get("geometry")
            if not g or g["type"] != "Point":
                continue
            lon, lat = g["coordinates"][:2]
            p = proj(Point(lon, lat), TO_3067)
            if len(tree.query(p, predicate="dwithin", distance=SITE_DEDUP_M)):
                continue
            sites.append((f"lipas{f['properties']['id']}", kind, f["properties"].get("nimi_fi") or "", lon, lat))
            added += 1
    log(f"sites: {len(sites)} ({added} from Lipas not in OSM), parkings: {len(parkings)}")
    return sites, parkings


# --- Path network for connectors -----------------------------------------

def cell(lon: float, lat: float):
    return (int(lon / 0.02), int(lat / 0.01))  # ~1 km cells in Finland


FIRST_COORD = re.compile(r"LINESTRING\(([-\d.]+) ([-\d.]+)")


def load_path_network(edges_csv: Path, site_lonlats: list):
    need = set()
    for lon, lat in site_lonlats:
        cx, cy = cell(lon, lat)
        need.update((cx + dx, cy + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    rows = []
    csv.field_size_limit(1 << 30)
    with open(edges_csv) as f:
        for row in csv.reader(f):
            m = FIRST_COORD.match(row[7])
            if m and cell(float(m.group(1)), float(m.group(2))) in need:
                rows.append((int(row[2]), int(row[3]), row[7]))
    geoms = proj(shapely.from_wkt(np.array([r[2] for r in rows])), TO_3067)
    g = nx.Graph()
    node_xy = {}
    for i, (s, t, _) in enumerate(rows):
        c = shapely.get_coordinates(geoms[i])
        node_xy[s] = c[0]
        node_xy[t] = c[-1]
        w = geoms[i].length
        if not g.has_edge(s, t) or g[s][t]["weight"] > w:
            g.add_edge(s, t, weight=w, gi=i, src=s)
    log(f"path network near sites: {len(rows)} edges, {g.number_of_nodes()} nodes")
    return g, geoms, node_xy


def build_connectors(sites, site_pts, network: list, path_net):
    g, pgeoms, node_xy = path_net
    ntree = STRtree(network)
    node_ids = list(node_xy.keys())
    node_pts = shapely.points(np.array([node_xy[n] for n in node_ids]))
    nodetree = STRtree(node_pts)
    connectors = []
    stats = defaultdict(int)
    for si, p in enumerate(site_pts):
        ni = ntree.nearest(p)
        d = p.distance(network[ni])
        if d < 0.5:
            stats["on_route"] += 1
            continue
        if d > CONNECTOR_MAX_M:
            stats["too_far"] += 1
            continue
        if d <= DIRECT_LINK_M:
            connectors.append(LineString([p, shapely.ops.nearest_points(network[ni], p)[0]]))
            stats["direct"] += 1
            continue
        # Multi-source Dijkstra from path nodes near the site.
        starts = nodetree.query(p, predicate="dwithin", distance=PATH_START_M)
        best = None
        if len(starts):
            v = ("site", si)
            g.add_node(v)
            for k in starts:
                g.add_edge(v, node_ids[k], weight=p.distance(node_pts[k]), gi=-1, src=v)
            dist, paths = nx.single_source_dijkstra(g, v, cutoff=CONNECTOR_MAX_M)
            g.remove_node(v)
            reached = [n for n in dist if not isinstance(n, tuple)]
            if reached:
                rp = shapely.points(np.array([node_xy[n] for n in reached]))
                pairs = ntree.query(rp, predicate="dwithin", distance=PATH_END_M)
                for ri, li in zip(*pairs):
                    end_d = rp[ri].distance(network[li])
                    total = dist[reached[ri]] + end_d
                    if total <= CONNECTOR_MAX_M and (best is None or total < best[0]):
                        best = (total, paths[reached[ri]], li, rp[ri])
        if best:
            _, path, li, endp = best
            coords = [np.array([p.x, p.y])]
            for a, b in zip(path[1:-1], path[2:]):
                e = g[a][b]
                c = shapely.get_coordinates(pgeoms[e["gi"]])
                coords.extend(c if e["src"] == a else c[::-1])
            if len(path) == 2:  # site -> single path node already on the route
                coords.append(node_xy[path[1]])
            coords.append(shapely.get_coordinates(shapely.ops.nearest_points(network[li], endp)[0])[0])
            line = LineString(coords)
            if line.length > 0:
                connectors.append(line)
                stats["path"] += 1
                continue
        if d <= STRAIGHT_FALLBACK_M:
            connectors.append(LineString([p, shapely.ops.nearest_points(network[ni], p)[0]]))
            stats["straight_fallback"] += 1
        else:
            stats["no_path"] += 1
    log(f"connectors: {dict(stats)}")
    return connectors, stats


# --- Gap closing ---------------------------------------------------------

def gap_links(lines: list) -> list:
    tree = STRtree(lines)
    links = []
    for i, line in enumerate(lines):
        for end in (Point(line.coords[0]), Point(line.coords[-1])):
            near = [j for j in tree.query(end, predicate="dwithin", distance=SNAP_M) if j != i]
            if not near:
                continue
            ds = [end.distance(lines[j]) for j in near]
            if min(ds) < 0.01:
                continue
            j = near[int(np.argmin(ds))]
            links.append(LineString([end, shapely.ops.nearest_points(lines[j], end)[0]]))
    log(f"gap links: {len(links)}")
    return links


# --- Noding and chain merging --------------------------------------------

def key(xy) -> tuple:
    return (round(float(xy[0]), 2), round(float(xy[1]), 2))


def node_and_merge(routes: list, connectors: list):
    noded = shapely.union_all(np.array(routes + connectors))
    segs = [s for s in explode_lines(noded) if s.length > 0]
    ctree = STRtree(connectors) if connectors else None
    rtree = STRtree(routes)
    mids = shapely.line_interpolate_point(np.array(segs), 0.5, normalized=True)
    is_conn = np.zeros(len(segs), dtype=bool)
    if ctree is not None:
        on_c = set(ctree.query(mids, predicate="dwithin", distance=0.5)[0])
        on_r = set(rtree.query(mids, predicate="dwithin", distance=0.5)[0])
        for i in on_c - on_r:
            is_conn[i] = True
    log(f"noded: {len(segs)} segments ({int(is_conn.sum())} connector)")

    coords = [shapely.get_coordinates(s) for s in segs]
    ends = [(key(c[0]), key(c[-1])) for c in coords]
    adj = defaultdict(list)
    for i, (a, b) in enumerate(ends):
        adj[a].append(i)
        adj[b].append(i)
    used = np.zeros(len(segs), dtype=bool)
    merged = []

    def extend(chain_coords, node, cls, start_node):
        while len(adj[node]) == 2 and node != start_node:
            nxt = [j for j in adj[node] if not used[j]]
            if not nxt or is_conn[nxt[0]] != cls:
                break
            j = nxt[0]
            used[j] = True
            c = coords[j] if ends[j][0] == node else coords[j][::-1]
            chain_coords.append(c[1:])
            node = ends[j][1] if ends[j][0] == node else ends[j][0]
        return node

    for i in range(len(segs)):
        if used[i]:
            continue
        used[i] = True
        cls = bool(is_conn[i])
        a, b = ends[i]
        fwd = [coords[i]]
        end_b = extend(fwd, b, cls, a)
        bwd = []
        end_a = extend(bwd, a, cls, end_b) if end_b != a else a
        parts = [c[::-1] for c in reversed(bwd)] + fwd
        merged.append((np.vstack(parts), cls))
    log(f"merged chains: {len(merged)} edges")
    return merged


def split_at_parkings(merged: list, parkings: list) -> list:
    """Add a vertex on the route where each nearby parking projects onto it.

    Adds no new lines: the walk from the car to the trail stays off-graph,
    like SPEC's snapping of start points (max PARKING_SNAP_M).
    """
    lines = [LineString(c) for c, _ in merged]
    tree = STRtree(lines)
    ppts = proj(np.array([Point(p[3], p[4]) for p in parkings]), TO_3067)
    pi, li = tree.query_nearest(ppts, max_distance=PARKING_SNAP_M, all_matches=False)
    cuts = defaultdict(list)
    for k, i in zip(pi, li):
        cuts[i].append(lines[i].project(ppts[k]))
    out, added = [], 0
    for i, (c, cls) in enumerate(merged):
        if i not in cuts:
            out.append((c, cls))
            continue
        line = lines[i]
        pos = [0.0]
        for d in sorted(cuts[i]):
            if d - pos[-1] >= SPLIT_MIN_GAP_M and line.length - d >= SPLIT_MIN_GAP_M:
                pos.append(d)
        pos.append(line.length)
        added += len(pos) - 2
        for a, b in zip(pos[:-1], pos[1:]):
            out.append((shapely.get_coordinates(shapely.ops.substring(line, a, b)), cls))
    log(f"parkings within {PARKING_SNAP_M:.0f} m of a route: {len(pi)}, new start vertices: {added}")
    return out


def main():
    pbf, lipas_dir, paths_dir, out_dir = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
    out_dir.mkdir(parents=True, exist_ok=True)

    osm_lines = list(osm_route_lines(pbf))
    lipas_lines = lipas_route_lines(lipas_dir, osm_lines)
    routes = osm_lines + lipas_lines
    routes = routes + gap_links(routes)
    log(f"route lines: {len(routes)}, {sum(l.length for l in routes) / 1000:.0f} km")

    sites, parkings = load_sites(paths_dir / "points.csv", lipas_dir)
    site_pts = proj(np.array([Point(s[3], s[4]) for s in sites]), TO_3067)
    rtree = STRtree(routes)
    near_route = [i for i, p in enumerate(site_pts)
                  if len(rtree.query(p, predicate="dwithin", distance=CONNECTOR_MAX_M))]
    log(f"sites within {CONNECTOR_MAX_M:.0f} m of a route: {len(near_route)}")
    path_net = load_path_network(paths_dir / "edges.csv", [(sites[i][3], sites[i][4]) for i in near_route])
    connectors, conn_stats = build_connectors(sites, site_pts, routes, path_net)

    merged = node_and_merge(routes, connectors)
    merged = split_at_parkings(merged, parkings)

    # Drop tiny isolated components.
    g = nx.Graph()
    for i, (c, _) in enumerate(merged):
        g.add_edge(key(c[0]), key(c[-1]), i=i) if key(c[0]) != key(c[-1]) else g.add_node(key(c[0]))
    lengths = [LineString(c).length for c, _ in merged]
    comp_of = {}
    comp_len = []
    for ci, comp in enumerate(nx.connected_components(g)):
        for n in comp:
            comp_of[n] = ci
        comp_len.append(0.0)
    for i, (c, _) in enumerate(merged):
        comp_len[comp_of[key(c[0])]] += lengths[i]
    keep = [i for i, (c, _) in enumerate(merged) if comp_len[comp_of[key(c[0])]] >= MIN_COMPONENT_M]
    big = sorted(comp_len, reverse=True)
    log(f"components: {len(comp_len)}, kept edges {len(keep)}/{len(merged)}, "
        f"largest components km: {[round(x / 1000) for x in big[:5]]}")

    node_id = {}
    total_m = conn_m = 0.0
    with open(out_dir / "edges.csv", "w", newline="") as f:
        w = csv.writer(f)
        for eid, i in enumerate(keep, start=1):
            c, cls = merged[i]
            line = LineString(c)
            length = line.length
            simp = line.simplify(SIMPLIFY_M, preserve_topology=False)
            ll = proj(simp, TO_4326)
            s = node_id.setdefault(key(c[0]), len(node_id) + 1)
            t = node_id.setdefault(key(c[-1]), len(node_id) + 1)
            wkt = shapely.to_wkt(ll, rounding_precision=6, trim=True)
            w.writerow([eid, s, t, round(length, 1), "connector" if cls else "marked_trail", wkt])
            total_m += length
            conn_m += length if cls else 0
    with open(out_dir / "points.csv", "w", newline="") as f:
        w = csv.writer(f)
        for rec in sites + parkings:
            w.writerow(rec)
    summary = {
        "edges": len(keep), "nodes": len(node_id), "total_km": round(total_m / 1000),
        "connector_km": round(conn_m / 1000), "connectors": conn_stats,
        "sites": len(sites), "parkings": len(parkings),
    }
    json.dump(summary, open(out_dir / "summary.json", "w"), indent=2)
    log(f"done: {summary}")


if __name__ == "__main__":
    main()
