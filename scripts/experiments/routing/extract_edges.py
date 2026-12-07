"""
Routing experiment (SPEC.md, phase 1 step 2): turn an OSM extract into
routing graph edges and point features, written as CSV for COPY into Postgres.

Edges are OSM ways split at every node shared by more than one way, so each
edge connects two junctions/endpoints. OSM node ids are used directly as
pgRouting vertex ids (no pgr_createTopology needed).

Input should be pre-filtered with osmium (see run_import.sh).

Usage:
  .venv/bin/python -I scripts/experiments/routing/extract_edges.py \
      data/osm/routing-filtered.osm.pbf data/osm/out [--highways path,footway,track,bridleway]
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
from collections import Counter

import osmium

DEFAULT_HIGHWAYS = ("path", "footway", "track", "bridleway")
# Only these tags are kept on edges (SPEC: import only the tags that are needed).
KEEP_TAGS = ("highway", "surface", "tracktype", "sac_scale", "trail_visibility", "name")
PAVED = {"asphalt", "paved", "concrete", "paving_stones", "sett", "chipseal"}
ROUGH_SAC = {"demanding_mountain_hiking", "alpine_hiking", "demanding_alpine_hiking", "difficult_alpine_hiking"}
ROUGH_VISIBILITY = {"bad", "horrible", "no"}
MARKED_ROUTES = {"hiking", "foot", "nordic_walking"}
OVERNIGHT_SHELTER_TYPES = {"lean_to", "basic_hut"}


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def walkable(tags, highways: set[str]) -> bool:
    if tags.get("highway") not in highways:
        return False
    foot = tags.get("foot")
    if foot == "no":
        return False
    if tags.get("access") in ("private", "no") and foot not in ("yes", "designated", "permissive"):
        return False
    if tags.get("area") == "yes":
        return False
    return True


def terrain_class(tags, marked: bool) -> str:
    """SPEC enum: road / marked_trail / path / rough."""
    hw = tags.get("highway")
    if tags.get("sac_scale") in ROUGH_SAC or tags.get("trail_visibility") in ROUGH_VISIBILITY:
        return "rough"
    if marked:
        return "marked_trail"
    if hw == "track" or hw not in ("path", "footway", "bridleway"):
        return "road"
    return "path"


class MarkedWays(osmium.SimpleHandler):
    """Pass 1: ways that belong to hiking/foot route relations."""

    def __init__(self):
        super().__init__()
        self.ways: set[int] = set()

    def relation(self, r):
        if r.tags.get("type") == "route" and r.tags.get("route") in MARKED_ROUTES:
            for m in r.members:
                if m.type == "w":
                    self.ways.add(m.ref)


class NodeUsage(osmium.SimpleHandler):
    """Pass 2: how many walkable ways use each node (junction detection)."""

    def __init__(self, highways: set[str]):
        super().__init__()
        self.highways = highways
        self.count: Counter[int] = Counter()

    def way(self, w):
        if walkable(w.tags, self.highways):
            nodes = w.nodes
            for i, n in enumerate(nodes):
                # endpoints always count twice so they become vertices
                self.count[n.ref] += 2 if i in (0, len(nodes) - 1) else 1


class EdgeWriter(osmium.SimpleHandler):
    """Pass 3: split ways at junctions, write edges and point features."""

    def __init__(self, highways, usage, marked, edges_csv, points_csv):
        super().__init__()
        self.highways = highways
        self.usage = usage
        self.marked = marked
        self.edges = csv.writer(edges_csv)
        self.points = csv.writer(points_csv)
        self.edge_id = 0
        self.stats = Counter()

    # -- point features (overnight sites and parking) -----------------------
    def _point_kind(self, tags) -> str | None:
        if tags.get("amenity") == "shelter" and tags.get("shelter_type") in OVERNIGHT_SHELTER_TYPES:
            return tags.get("shelter_type")
        if tags.get("tourism") == "wilderness_hut":
            return "wilderness_hut"
        if tags.get("tourism") == "camp_site":
            return "camp_site"
        if tags.get("amenity") == "parking" and tags.get("access") not in ("private", "no", "customers"):
            return "parking"
        return None

    def node(self, n):
        kind = self._point_kind(n.tags)
        if kind and n.location.valid():
            self.points.writerow([f"n{n.id}", kind, n.tags.get("name", ""), f"{n.location.lon:.6f}", f"{n.location.lat:.6f}"])
            self.stats[f"point_{kind}"] += 1

    def _area_point(self, w, kind):
        locs = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        if not locs:
            return
        lon = sum(p[0] for p in locs) / len(locs)
        lat = sum(p[1] for p in locs) / len(locs)
        self.points.writerow([f"w{w.id}", kind, w.tags.get("name", ""), f"{lon:.6f}", f"{lat:.6f}"])
        self.stats[f"point_{kind}"] += 1

    # -- edges ----------------------------------------------------------------
    def way(self, w):
        kind = self._point_kind(w.tags)
        if kind:
            self._area_point(w, kind)
        if not walkable(w.tags, self.highways):
            return
        nodes = [(nd.ref, nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        if len(nodes) < 2:
            self.stats["ways_skipped_no_geometry"] += 1
            return
        tags = {k: w.tags[k] for k in KEEP_TAGS if k in w.tags}
        surface = w.tags.get("surface")
        if surface in PAVED:
            tags["paved"] = True
        tclass = terrain_class(w.tags, w.id in self.marked)
        tags_json = json.dumps(tags, ensure_ascii=False, separators=(",", ":"))
        self.stats["ways"] += 1

        start = 0
        for i in range(1, len(nodes)):
            if i == len(nodes) - 1 or self.usage[nodes[i][0]] > 1:
                seg = nodes[start : i + 1]
                if seg[0][0] != seg[-1][0] or len(seg) > 2:
                    length = sum(haversine_m(a[1], a[2], b[1], b[2]) for a, b in zip(seg, seg[1:]))
                    if length > 0:
                        self.edge_id += 1
                        wkt = "LINESTRING(" + ",".join(f"{p[1]:.6f} {p[2]:.6f}" for p in seg) + ")"
                        self.edges.writerow([self.edge_id, w.id, seg[0][0], seg[-1][0], f"{length:.1f}", tclass, tags_json, wkt])
                        self.stats[f"edges_{tclass}"] += 1
                        self.stats["length_km_" + tclass] += length / 1000
                start = i


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--highways", default=",".join(DEFAULT_HIGHWAYS))
    ap.add_argument("--no-points", action="store_true")
    args = ap.parse_args()
    highways = set(args.highways.split(","))
    os.makedirs(args.outdir, exist_ok=True)

    marked = MarkedWays()
    marked.apply_file(args.pbf)
    usage = NodeUsage(highways)
    usage.apply_file(args.pbf)
    print(f"marked ways: {len(marked.ways)}, nodes on walkable ways: {len(usage.count)}", file=sys.stderr)

    with open(os.path.join(args.outdir, "edges.csv"), "w", newline="") as e, open(
        os.path.join(args.outdir, "points.csv"), "w", newline=""
    ) as p:
        writer = EdgeWriter(highways, usage.count, marked.ways, e, p if not args.no_points else open(os.devnull, "w"))
        writer.apply_file(args.pbf, locations=True, idx="flex_mem")
    stats = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in sorted(writer.stats.items())}
    stats["edges_total"] = writer.edge_id
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
