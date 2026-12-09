"""Lipas: overnight/service places and marked route lines (WFS, GeoJSON)."""

import json
import re
from pathlib import Path

from common import log, wfs_fetch_all

WFS = "https://lipas.fi/geoserver/lipas/ows"
ATTRIBUTE_FIELDS = {
    "www": "website",
    "vapaa_kaytto": "free_use",
    "yleiso_wc": "toilet",
    "omistaja": "owner",
    "yllapitaja": "maintainer",
    "kunta_nimi_fi": "municipality",
    "puhelinnumero": "phone",
}


def fetch_layer(layer: str, cache_dir: Path) -> list[dict]:
    path = cache_dir / f"{layer}.geojson"
    if not path.exists():
        path.write_bytes(wfs_fetch_all(WFS, f"lipas:{layer}", "id"))
    feats = json.loads(path.read_bytes())["features"]
    log(f"Lipas {layer}: {len(feats)} features")
    return feats


def apply_text_rules(category: str, text: str, rules: list[dict] | None, name: str = "") -> tuple[str, dict]:
    """First matching rule wins. nameOnly rules match the name only; `unless` is checked against name + description."""
    attrs: dict = {}
    for rule in rules or []:
        if not re.search(rule["pattern"], name.lower() if rule.get("nameOnly") else text):
            continue
        if rule.get("unless") and re.search(rule["unless"], text):
            continue
        category = rule.get("category", category)
        attrs.update(rule.get("attributes", {}))
        break
    return category, attrs


def places(place_types: list[dict], cache_dir: Path) -> list[dict]:
    out = []
    for pt in place_types:
        for f in fetch_layer(pt["layer"], cache_dir):
            g, p = f.get("geometry"), f["properties"]
            if not g or g["type"] != "Point":
                continue
            name = (p.get("nimi_fi") or "").strip() or None
            desc = (p.get("lisatieto_fi") or "").strip() or None
            category, attrs = apply_text_rules(pt["category"], f"{name or ''} {desc or ''}".lower(), pt.get("rules"), name or "")
            for src, dst in ATTRIBUTE_FIELDS.items():
                v = p.get(src)
                if v not in (None, "", "Ei tietoa"):
                    attrs[dst] = v
            attrs["lipas_type"] = pt["typeCode"]
            out.append({
                "key": f"lipas:{p['id']}", "source": "lipas", "category": category, "name": name,
                "description": desc, "lon": g["coordinates"][0], "lat": g["coordinates"][1], "attributes": attrs,
            })
    return out


def routes(route_types: list[dict], cache_dir: Path) -> list[dict]:
    """One record per Lipas route id: list of LineString coordinate lists (EPSG:4326)."""
    by_id: dict[int, dict] = {}
    for rt in route_types:
        for f in fetch_layer(rt["layer"], cache_dir):
            g, p = f.get("geometry"), f["properties"]
            if not g or g["type"] != "LineString" or len(g["coordinates"]) < 2:
                continue
            rec = by_id.setdefault(p["id"], {
                "lipas_id": p["id"], "type_code": rt["typeCode"], "route_type": rt["routeType"],
                "name": (p.get("nimi_fi") or "").strip() or None,
                "description": (p.get("lisatieto_fi") or "").strip() or None,
                "attributes": {k: p[k] for k in ("www", "pintamateriaali", "reitin_pituus_km", "kunta_nimi_fi",
                                                 "esteettomyys_tietoa", "taukopaikat_lkm") if p.get(k) not in (None, "")},
                "lines": [],
            })
            rec["lines"].append([c[:2] for c in g["coordinates"]])
    return list(by_id.values())
