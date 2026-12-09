"""OSM: places, marked route ways, path network (connectors only) and water.

One osmium tags-filter run shrinks the Finland extract, then two pyosmium
passes read it: relations first (route member ways), then everything else
with node locations and multipolygon assembly.
"""

import subprocess
from pathlib import Path

import numpy as np
import osmium
import shapely

from common import log
from lipas import apply_text_rules

PATH_HIGHWAYS = {"path", "footway", "track", "bridleway"}
SKIP_ROLES = {"platform", "guidepost", "information", "stop"}
FILTER_EXPRESSIONS = [
    "r/route=hiking,foot",
    "nwr/natural=water,coastline",
    "nwr/waterway=riverbank",
    "nwr/amenity=shelter,toilets,drinking_water,parking",
    "nwr/tourism=wilderness_hut,camp_site,viewpoint",
    "nwr/leisure=firepit",
    "w/highway=" + ",".join(sorted(PATH_HIGHWAYS)),
]


def prefilter(src: Path, dst: Path) -> None:
    subprocess.run(["osmium", "tags-filter", str(src), *FILTER_EXPRESSIONS, "-O", "-o", str(dst)], check=True)
    log(f"OSM prefilter: {dst.stat().st_size / 1e6:.0f} MB")


def cell(lon: float, lat: float) -> tuple[int, int]:
    """~1 km grid cell (0.02° × 0.01°) used to keep only paths near overnight sites."""
    return (int(lon / 0.02), int(lat / 0.01))


def cells_around(points, radius_cells: int) -> set:
    out = set()
    r = range(-radius_cells, radius_cells + 1)
    for lon, lat in points:
        cx, cy = cell(lon, lat)
        out.update((cx + dx, cy + dy) for dx in r for dy in r)
    return out


def match_rule(tags, rules: list[dict]) -> dict | None:
    if tags.get("access") in ("private", "no"):
        return None
    for rule in rules:
        ok = True
        for k, v in rule["tags"].items():
            tv = tags.get(k)
            if tv is None or (tv not in v if isinstance(v, list) else tv != v):
                ok = False
                break
        if ok:
            return rule
    return None


class RelationPass(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.route_way_ids: set[int] = set()
        self.relations = 0
        # Relation id -> name, route type and member way ids (map layer osm_routes).
        self.route_relations: dict[int, dict] = {}

    def relation(self, r):
        if r.tags.get("type") == "route" and r.tags.get("route") in ("hiking", "foot"):
            self.relations += 1
            ways = []
            for m in r.members:
                if m.type == "w" and m.role not in SKIP_ROLES:
                    self.route_way_ids.add(m.ref)
                    ways.append(m.ref)
            name = r.tags.get("name") or r.tags.get("name:fi")
            self.route_relations[r.id] = {"name": name, "route": r.tags.get("route"), "ways": ways}


class MainPass(osmium.SimpleHandler):
    def __init__(self, route_way_ids, rules, attr_tags, overnight, site_lonlats, path_radius_cells):
        super().__init__()
        self.route_way_ids = route_way_ids
        self.rules = rules
        self.attr_tags = attr_tags
        self.overnight = set(overnight)
        self.site_lonlats = list(site_lonlats)
        self.path_radius_cells = path_radius_cells
        self.need_cells: set | None = None
        self.places: list[dict] = []
        self.route_lines: list[np.ndarray] = []
        self.route_way_coords: dict[int, np.ndarray] = {}
        self.paths: list[tuple[np.ndarray, np.ndarray]] = []
        self.water_wkb: list[bytes] = []
        self.coast: list[np.ndarray] = []
        self.wkb = osmium.geom.WKBFactory()

    def _place(self, key: str, tags, lon: float, lat: float) -> str | None:
        rule = match_rule(tags, self.rules)
        if rule is None:
            return None
        name = tags.get("name")
        desc = tags.get("description")
        category, attrs = apply_text_rules(rule["category"], f"{name or ''} {desc or ''}".lower(), rule.get("rules"), name or "")
        for t in self.attr_tags:
            if t in tags:
                attrs[t] = tags[t]
        self.places.append({"key": key, "source": "osm", "category": category, "name": name, "description": desc,
                            "lon": lon, "lat": lat, "attributes": attrs})
        return category

    def node(self, n):
        if n.tags and n.location.valid():
            cat = self._place(f"osm:n{n.id}", n.tags, n.location.lon, n.location.lat)
            if cat in self.overnight:
                self.site_lonlats.append((n.location.lon, n.location.lat))

    def way(self, w):
        if self.need_cells is None:  # all nodes seen: fix the area where paths are kept
            self.need_cells = cells_around(self.site_lonlats, self.path_radius_cells)
        tags = w.tags
        if w.id in self.route_way_ids:
            coords = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if len(coords) >= 2:
                arr = np.array(coords)
                self.route_lines.append(arr)
                self.route_way_coords[w.id] = arr
        if tags.get("highway") in PATH_HIGHWAYS and tags.get("access") not in ("private", "no"):
            nodes = [(n.ref, n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if len(nodes) >= 2 and any(cell(lon, lat) in self.need_cells for _, lon, lat in nodes):
                arr = np.array(nodes)
                self.paths.append((arr[:, 0].astype(np.int64), arr[:, 1:].astype(np.float64)))
        if tags.get("natural") == "coastline":
            coords = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if len(coords) >= 2:
                self.coast.append(np.array(coords))

    def area(self, a):
        tags = a.tags
        is_water = tags.get("natural") == "water" or tags.get("waterway") == "riverbank"
        rule = match_rule(tags, self.rules) if not is_water else None
        if not is_water and rule is None:
            return
        try:
            wkb = self.wkb.create_multipolygon(a)
        except Exception:  # noqa: BLE001 - broken multipolygons are skipped
            return
        if is_water:
            self.water_wkb.append(wkb)
            return
        c = shapely.from_wkb(wkb).centroid
        key = f"osm:{'w' if a.from_way() else 'r'}{a.orig_id()}"
        self._place(key, tags, c.x, c.y)


def read(pbf: Path, work: Path, cfg: dict, lipas_site_lonlats: list) -> MainPass:
    filtered = work / "osm-filtered.osm.pbf"
    prefilter(pbf, filtered)
    rp = RelationPass()
    rp.apply_file(str(filtered))
    log(f"OSM: {rp.relations} hiking/foot route relations, {len(rp.route_way_ids)} member ways")
    pt = cfg["placeTypes"]
    connector_max = cfg["app"]["routing"]["connectorMaxM"]
    radius_cells = int(np.ceil((connector_max + cfg["app"]["import"]["graph"]["pathStartM"]) / 700)) + 1
    mp = MainPass(rp.route_way_ids, pt["osmPlaceRules"], pt["osmAttributeTags"], pt["overnightCategories"],
                  lipas_site_lonlats, radius_cells)
    mp.apply_file(str(filtered), locations=True)
    mp.route_relations = rp.route_relations
    log(f"OSM: {len(mp.places)} places, {len(mp.route_lines)} route ways, {len(mp.paths)} path ways near sites, "
        f"{len(mp.water_wkb)} water areas, {len(mp.coast)} coastline ways")
    return mp
