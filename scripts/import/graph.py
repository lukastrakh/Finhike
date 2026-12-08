"""Routing graph: marked routes + connectors to overnight sites (SPEC step 5).

All geometry here is in EPSG:3067 (metres).
"""

from collections import defaultdict

import networkx as nx
import numpy as np
import shapely
import shapely.ops
from shapely import LineString, Point, STRtree

from common import TO_3067, explode_lines, log, proj

SRC_OSM, SRC_LIPAS, SRC_CONNECTOR = "osm", "lipas_route", "connector"


def dedupe_lipas(osm_lines: list, lipas_lines: list, g: dict) -> list:
    """Drop parts of Lipas lines that duplicate OSM lines (or earlier Lipas lines)."""
    accepted = list(osm_lines)
    out = []
    tree = STRtree(accepted) if accepted else None
    for line in lipas_lines:
        near = tree.query(line, predicate="dwithin", distance=g["duplicateM"]) if tree is not None else []
        rest = line.difference(shapely.union_all([accepted[i] for i in near]).buffer(g["duplicateM"])) if len(near) else line
        if rest.is_empty:
            continue
        for part in explode_lines(shapely.line_merge(rest)):
            if part.length >= g["minPartM"]:
                out.append(part)
    return out


def dedupe_lipas_all(osm_lines: list, lipas_by_layer: list[list], g: dict) -> list:
    """Layers in priority order; each is de-duplicated against OSM and the layers before it."""
    kept: list = []
    for layer in lipas_by_layer:
        kept.extend(dedupe_lipas(osm_lines + kept, layer, g))
    return kept


def gap_links(lines: list, snap_m: float) -> list:
    tree = STRtree(lines)
    links = []
    for i, line in enumerate(lines):
        for end in (Point(line.coords[0]), Point(line.coords[-1])):
            near = [j for j in tree.query(end, predicate="dwithin", distance=snap_m) if j != i]
            if not near:
                continue
            ds = [end.distance(lines[j]) for j in near]
            if min(ds) < 0.01:
                continue
            j = near[int(np.argmin(ds))]
            links.append(LineString([end, shapely.ops.nearest_points(lines[j], end)[0]]))
    return links


def path_network(paths: list[tuple[np.ndarray, np.ndarray]]):
    """Graph of OSM path ways, one edge per consecutive node pair (EPSG:3067 coordinates)."""
    g = nx.Graph()
    node_xy: dict[int, np.ndarray] = {}
    for ids, lonlat in paths:
        x, y = TO_3067.transform(lonlat[:, 0], lonlat[:, 1])
        for k in range(len(ids)):
            node_xy[int(ids[k])] = np.array([x[k], y[k]])
        seg = np.hypot(np.diff(x), np.diff(y))
        for k in range(len(ids) - 1):
            g.add_edge(int(ids[k]), int(ids[k + 1]), weight=float(seg[k]))
    return g, node_xy


def build_connectors(site_pts: list, network: list, g_paths, node_xy, cfg) -> tuple[list, dict, dict]:
    """Returns connector lines, stats and site index -> how it was joined."""
    g = cfg["app"]["import"]["graph"]
    max_m = cfg["app"]["routing"]["connectorMaxM"]
    ntree = STRtree(network)
    node_ids = list(node_xy.keys())
    node_pts = shapely.points(np.array([node_xy[n] for n in node_ids])) if node_ids else np.array([])
    nodetree = STRtree(node_pts) if node_ids else None
    connectors, stats, joined = [], defaultdict(int), {}

    def straight(p, li):
        return LineString([p, shapely.ops.nearest_points(network[li], p)[0]])

    for si, p in enumerate(site_pts):
        li = ntree.nearest(p)
        d = p.distance(network[li])
        if d < 0.5:
            stats["on_route"] += 1
            joined[si] = "on_route"
            continue
        if d > max_m:
            stats["too_far"] += 1
            continue
        if d <= g["directLinkM"]:
            connectors.append(straight(p, li))
            stats["direct"] += 1
            joined[si] = "direct"
            continue
        best = None
        starts = nodetree.query(p, predicate="dwithin", distance=g["pathStartM"]) if nodetree is not None else []
        if len(starts):
            v = ("site", si)
            g_paths.add_node(v)
            for k in starts:
                g_paths.add_edge(v, node_ids[k], weight=p.distance(node_pts[k]))
            dist, paths = nx.single_source_dijkstra(g_paths, v, cutoff=max_m)
            g_paths.remove_node(v)
            reached = [n for n in dist if not isinstance(n, tuple)]
            if reached:
                rp = shapely.points(np.array([node_xy[n] for n in reached]))
                for ri, lj in zip(*ntree.query(rp, predicate="dwithin", distance=g["pathEndM"])):
                    total = dist[reached[ri]] + rp[ri].distance(network[lj])
                    if total <= max_m and (best is None or total < best[0]):
                        best = (total, paths[reached[ri]], lj, rp[ri])
        if best:
            _, path, lj, endp = best
            coords = [(p.x, p.y)] + [tuple(node_xy[n]) for n in path[1:]]
            coords.append(shapely.ops.nearest_points(network[lj], endp)[0].coords[0])
            line = LineString(coords)
            if line.length > 0:
                connectors.append(line)
                stats["path"] += 1
                joined[si] = "path"
                continue
        if d <= g["straightFallbackM"]:
            connectors.append(straight(p, li))
            stats["straight_fallback"] += 1
            joined[si] = "straight_fallback"
        else:
            stats["no_path"] += 1
    return connectors, dict(stats), joined


def key(xy) -> tuple:
    return (round(float(xy[0]), 2), round(float(xy[1]), 2))


def node_and_merge(osm_lines: list, lipas_lines: list, connectors: list) -> list[tuple[np.ndarray, str]]:
    """Node all lines at intersections, then merge degree-2 chains of the same class."""
    all_lines = osm_lines + lipas_lines + connectors
    segs = [s for s in explode_lines(shapely.union_all(np.array(all_lines))) if s.length > 0]
    mids = shapely.line_interpolate_point(np.array(segs), 0.5, normalized=True)
    src = np.full(len(segs), SRC_LIPAS, dtype=object)

    def near(lines):
        return set(STRtree(lines).query(mids, predicate="dwithin", distance=0.5)[0]) if lines else set()

    on_osm, on_route = near(osm_lines), near(osm_lines + lipas_lines)
    for i in on_osm:
        src[i] = SRC_OSM
    for i in near(connectors) - on_route:
        src[i] = SRC_CONNECTOR
    is_conn = src == SRC_CONNECTOR

    coords = [shapely.get_coordinates(s) for s in segs]
    lens = np.array([s.length for s in segs])
    ends = [(key(c[0]), key(c[-1])) for c in coords]
    adj = defaultdict(list)
    for i, (a, b) in enumerate(ends):
        adj[a].append(i)
        adj[b].append(i)
    used = np.zeros(len(segs), dtype=bool)
    merged = []

    def extend(parts, by_src, node, cls, stop):
        while len(adj[node]) == 2 and node != stop:
            nxt = [j for j in adj[node] if not used[j]]
            if not nxt or is_conn[nxt[0]] != cls:
                break
            j = nxt[0]
            used[j] = True
            c = coords[j] if ends[j][0] == node else coords[j][::-1]
            parts.append(c[1:])
            by_src[src[j]] += lens[j]
            node = ends[j][1] if ends[j][0] == node else ends[j][0]
        return node

    for i in range(len(segs)):
        if used[i]:
            continue
        used[i] = True
        cls = bool(is_conn[i])
        by_src = defaultdict(float)
        by_src[src[i]] += lens[i]
        a, b = ends[i]
        fwd = [coords[i]]
        end_b = extend(fwd, by_src, b, cls, a)
        bwd: list = []
        if end_b != a:
            extend(bwd, by_src, a, cls, end_b)
        parts = [c[::-1] for c in reversed(bwd)] + fwd
        merged.append((np.vstack(parts), max(by_src, key=by_src.get)))
    return merged


def split_at_points(merged: list, pts: list, max_m: float, min_gap: float) -> list:
    """Add a vertex where each point projects onto its nearest edge (no new lines)."""
    if not pts:
        return merged
    lines = [LineString(c) for c, _ in merged]
    tree = STRtree(lines)
    pi, li = tree.query_nearest(np.array(pts), max_distance=max_m, all_matches=False)
    cuts = defaultdict(list)
    for k, i in zip(pi, li):
        cuts[i].append(lines[i].project(pts[k]))
    out = []
    for i, (c, src) in enumerate(merged):
        if i not in cuts:
            out.append((c, src))
            continue
        line = lines[i]
        pos = [0.0]
        for d in sorted(cuts[i]):
            if d - pos[-1] >= min_gap and line.length - d >= min_gap:
                pos.append(d)
        pos.append(line.length)
        for a, b in zip(pos[:-1], pos[1:]):
            out.append((shapely.get_coordinates(shapely.ops.substring(line, a, b)), src))
    return out


def drop_small_components(merged: list, min_m: float) -> tuple[list, list]:
    g = nx.Graph()
    for i, (c, _) in enumerate(merged):
        g.add_edge(key(c[0]), key(c[-1]))
    comp_of, comp_len = {}, []
    for ci, comp in enumerate(nx.connected_components(g)):
        for n in comp:
            comp_of[n] = ci
        comp_len.append(0.0)
    lengths = [LineString(c).length for c, _ in merged]
    for i, (c, _) in enumerate(merged):
        comp_len[comp_of[key(c[0])]] += lengths[i]
    keep = [m for i, m in enumerate(merged) if comp_len[comp_of[key(m[0][0])]] >= min_m]
    return keep, sorted(comp_len, reverse=True)


def build(osm_lines_ll: list, lipas_routes: list, route_type_order: list[str], sites_ll: list, parkings_ll: list,
          paths, cfg, extra_pts_3067: list | None = None) -> dict:
    """
    osm_lines_ll: arrays of lon/lat; lipas_routes: records from lipas.routes();
    sites_ll / parkings_ll: (lon, lat) lists; extra_pts_3067: more points that
    get a vertex on the nearest route (wild-camp candidates). Returns edges and
    vertex assignments.
    """
    extra_pts_3067 = extra_pts_3067 or []
    g = cfg["app"]["import"]["graph"]
    routing = cfg["app"]["routing"]
    osm_lines = list(proj(np.array([LineString(c) for c in osm_lines_ll]), TO_3067))
    by_layer = []
    for rt in route_type_order:
        lines = [LineString(c) for r in lipas_routes if r["route_type"] == rt for c in r["lines"]]
        by_layer.append(list(proj(np.array(lines), TO_3067)) if lines else [])
    lipas_lines = dedupe_lipas_all(osm_lines, by_layer, g)
    links = gap_links(osm_lines + lipas_lines, g["gapSnapM"])
    lipas_lines = lipas_lines + links
    routes = osm_lines + lipas_lines
    log(f"graph: {len(osm_lines)} OSM lines, {len(lipas_lines) - len(links)} Lipas parts after de-dup, "
        f"{len(links)} gap links, {sum(l.length for l in routes) / 1000:.0f} km")

    site_pts = list(proj(np.array([Point(x) for x in sites_ll]), TO_3067)) if sites_ll else []
    park_pts = list(proj(np.array([Point(x) for x in parkings_ll]), TO_3067)) if parkings_ll else []
    g_paths, node_xy = path_network(paths)
    log(f"graph: path network {g_paths.number_of_nodes()} nodes, {g_paths.number_of_edges()} edges")
    connectors, conn_stats, joined = build_connectors(site_pts, routes, g_paths, node_xy, cfg)
    log(f"graph: connectors {conn_stats}")

    merged = node_and_merge(osm_lines, lipas_lines, connectors)
    on_route_pts = [site_pts[i] for i, how in joined.items() if how == "on_route"]
    merged = split_at_points(merged, on_route_pts + park_pts, routing["startPointMaxSnapM"], g["startVertexMinGapM"])
    merged = split_at_points(merged, extra_pts_3067, g["startVertexMinGapM"], g["startVertexMinGapM"])
    merged, comp_len = drop_small_components(merged, g["minComponentM"])

    node_id: dict = {}
    edges = []
    for c, src in merged:
        s = node_id.setdefault(key(c[0]), len(node_id) + 1)
        t = node_id.setdefault(key(c[-1]), len(node_id) + 1)
        edges.append({"coords": c, "source": src, "source_vertex": s, "target_vertex": t,
                      "terrain_class": "connector" if src == SRC_CONNECTOR else "marked_trail"})
    vkeys = list(node_id.keys())
    vtree = STRtree(shapely.points(np.array(vkeys)))

    def assign(pts, max_m, mask=None):
        out = {}
        if not pts:
            return out
        idx, vi = vtree.query_nearest(np.array(pts), max_distance=max_m, all_matches=False)
        for k, v in zip(idx, vi):
            if mask is None or k in mask:
                out[int(k)] = (node_id[vkeys[v]], float(pts[k].distance(Point(vkeys[v]))))
        return out

    site_vertices = assign(site_pts, g["startVertexMinGapM"], set(joined.keys()))
    park_vertices = assign(park_pts, routing["startPointMaxSnapM"])
    extra_vertices = assign(extra_pts_3067, g["startVertexMinGapM"])
    stats = {
        "edges": len(edges), "vertices": len(node_id),
        "km": round(sum(LineString(e["coords"]).length for e in edges) / 1000),
        "connector_km": round(sum(LineString(e["coords"]).length for e in edges if e["terrain_class"] == "connector") / 1000),
        "components_largest_km": [round(x / 1000) for x in comp_len[:5]],
        "connectors": conn_stats, "sites_joined": len(site_vertices), "parkings_with_start_vertex": len(park_vertices),
        "extra_points_with_vertex": len(extra_vertices),
    }
    log(f"graph: {stats}")
    return {"edges": edges, "vertices": {v: k for k, v in node_id.items()}, "site_vertices": site_vertices,
            "park_vertices": park_vertices, "extra_vertices": extra_vertices, "stats": stats, "lines_3067": routes}
