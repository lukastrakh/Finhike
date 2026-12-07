"""SYKE nature protection areas (INSPIRE WFS, CC BY 4.0)."""

import json
from pathlib import Path

import shapely

from common import log, wfs_fetch_all

WFS = "https://paikkatiedot.ymparisto.fi/geoserver/inspire_ps/wfs"


def protected_areas(layers: list[str], kinds: dict[str, str], cache_dir: Path) -> list[dict]:
    """Records with geometry in EPSG:3067 (shapely), only areas in force."""
    out = []
    for layer in layers:
        path = cache_dir / f"{layer}.geojson"
        if not path.exists():
            path.write_bytes(wfs_fetch_all(WFS, f"inspire_ps:{layer}", "objectid", "EPSG:3067"))
        feats = json.loads(path.read_bytes())["features"]
        n = 0
        for f in feats:
            p, g = f["properties"], f.get("geometry")
            if not g or p.get("olotila") not in (None, "Voimassa"):
                continue
            geom = shapely.make_valid(shapely.geometry.shape(g))
            polys = [x for x in getattr(geom, "geoms", [geom]) if x.geom_type in ("Polygon", "MultiPolygon")]
            if not polys:
                continue
            abbr = p.get("tyyppilyhenne") or ""
            out.append({
                "source_key": f"syke:{p.get('lsaluetunnus') or p.get('kohdeid')}",
                "name": p.get("nimi") or None,
                "kind": kinds.get(abbr, "nature_reserve"),
                "type_code": abbr or None,
                "type_name": p.get("tyyppinimi") or None,
                "geom": shapely.union_all(polys),
            })
            n += 1
        log(f"SYKE {layer}: {n} areas in force")
    # The same area id can appear in several features: merge them.
    merged: dict[str, dict] = {}
    for r in out:
        if r["source_key"] in merged:
            merged[r["source_key"]]["geom"] = shapely.union(merged[r["source_key"]]["geom"], r["geom"])
        else:
            merged[r["source_key"]] = r
    return list(merged.values())
