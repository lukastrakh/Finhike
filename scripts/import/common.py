"""Shared helpers for the import pipeline."""

import json
import re
import ssl
import time
import urllib.request
from base64 import b64encode

import certifi

import numpy as np
import shapely
from pyproj import Transformer

TO_3067 = Transformer.from_crs(4326, 3067, always_xy=True)
TO_4326 = Transformer.from_crs(3067, 4326, always_xy=True)

_T0 = time.time()
_SSL = ssl.create_default_context(cafile=certifi.where())


def log(msg: str) -> None:
    print(f"[{time.time() - _T0:7.1f}s] {msg}", flush=True)


def proj(geoms, t):
    """Reproject a shapely geometry or array of geometries with a pyproj Transformer."""
    return shapely.transform(geoms, lambda xy: np.column_stack(t.transform(xy[:, 0], xy[:, 1])))


def explode_lines(g) -> list:
    if g is None or g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    if hasattr(g, "geoms"):
        out = []
        for x in g.geoms:
            out.extend(explode_lines(x))
        return out
    return []


def http_get(url: str, *, basic_user: str | None = None, timeout: int = 600, retries: int = 4) -> bytes:
    """GET with retries and exponential backoff. basic_user = API key as Basic auth user (MML)."""
    headers = {"User-Agent": "finhike-import/1.0"}
    if basic_user:
        headers["Authorization"] = "Basic " + b64encode(f"{basic_user}:".encode()).decode()
    last = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout, context=_SSL) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - network errors of all kinds are retried
            last = e
            time.sleep(2 ** attempt * 3)
    raise RuntimeError(f"GET failed after {retries} attempts: {url.split('?')[0]}: {last}")


def wfs_geojson_url(base: str, type_name: str, srs: str = "EPSG:4326") -> str:
    return (f"{base}?service=WFS&version=2.0.0&request=GetFeature&typeNames={type_name}"
            f"&outputFormat=application/json&srsName={srs}")


def wfs_fetch_all(base: str, type_name: str, sort_by: str, srs: str = "EPSG:4326", page: int = 5000) -> bytes:
    """All features of a WFS layer as one GeoJSON FeatureCollection (servers cap one response, e.g. 10 000)."""
    feats: list = []
    while True:
        url = wfs_geojson_url(base, type_name, srs) + f"&count={page}&startIndex={len(feats)}&sortBy={sort_by}"
        batch = json.loads(http_get(url, timeout=1200))["features"]
        feats.extend(batch)
        if len(batch) < page:
            break
    return json.dumps({"type": "FeatureCollection", "features": feats}).encode()


def clean_place_name(name: str | None, words: list[str]) -> str | None:
    """Separator slash becomes a comma; category words that are not the first word are lower-cased."""
    if not name:
        return name
    out = re.sub(r"\s+/\s+", ", ", name.strip())
    for w in words:
        out = re.sub(rf"(\S\s){re.escape(w.capitalize())}(?=[\s,.)]|$)", rf"\g<1>{w}", out)
    return out or None
