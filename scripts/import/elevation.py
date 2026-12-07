"""Elevation from the MML 2 m elevation model (WCS), resampled to 25 m tiles.

Tiles of TILE_M × TILE_M metres are requested with WCS scaling and cached on
disk. Edges whose geometry did not change since the last import reuse the
stored values (geom_hash), so a weekly run fetches only a few tiles.
"""

import io
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapely
import tifffile
from shapely import LineString

from common import http_get, log

WCS = "https://avoin-karttakuva.maanmittauslaitos.fi/ortokuvat-ja-korkeusmallit/wcs/v2"
COVERAGE = "korkeusmalli_2m"
TILE_M = 10000  # request unit; with 25 m pixels a tile is 400 × 400 (≈640 kB)
NODATA = -9999.0


class Dem:
    def __init__(self, api_key: str, cache_dir: Path, pixel_m: float):
        self.api_key = api_key
        self.cache_dir = cache_dir
        self.pixel_m = pixel_m
        self.size = int(round(TILE_M / pixel_m))
        self.tiles: dict[tuple[int, int], np.ndarray | None] = {}
        self.fetched = 0

    def _path(self, t):
        return self.cache_dir / f"{t[0]}_{t[1]}_{int(self.pixel_m)}.tif"

    def _load(self, t):
        path = self._path(t)
        if not path.exists():
            e0, n0 = t[0] * TILE_M, t[1] * TILE_M
            url = (f"{WCS}?service=WCS&version=2.0.1&request=GetCoverage&coverageId={COVERAGE}"
                   f"&subset=E({e0},{e0 + TILE_M})&subset=N({n0},{n0 + TILE_M})&format=image/tiff"
                   f"&scaleFactor={2.0 / self.pixel_m}")
            data = http_get(url, basic_user=self.api_key, timeout=120)
            path.write_bytes(data)
            self.fetched += 1
        try:
            arr = tifffile.imread(io.BytesIO(path.read_bytes())).astype(np.float32)
        except Exception:  # noqa: BLE001 - a broken/empty tile (outside coverage) gives NaNs
            return t, None
        arr[arr <= NODATA + 1] = np.nan
        return t, arr if arr.shape == (self.size, self.size) else None

    def prefetch(self, tiles: set) -> None:
        todo = [t for t in tiles if t not in self.tiles]
        with ThreadPoolExecutor(max_workers=6) as ex:
            for t, arr in ex.map(self._load, todo):
                self.tiles[t] = arr

    def sample(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Bilinear elevation at EPSG:3067 points (NaN where no data)."""
        out = np.full(len(x), np.nan, dtype=np.float32)
        tx, ty = np.floor(x / TILE_M).astype(int), np.floor(y / TILE_M).astype(int)
        for t in set(zip(tx.tolist(), ty.tolist())):
            arr = self.tiles.get(t)
            if arr is None:
                continue
            m = (tx == t[0]) & (ty == t[1])
            col = (x[m] - t[0] * TILE_M) / self.pixel_m - 0.5
            row = ((t[1] + 1) * TILE_M - y[m]) / self.pixel_m - 0.5
            c0 = np.clip(np.floor(col).astype(int), 0, self.size - 2)
            r0 = np.clip(np.floor(row).astype(int), 0, self.size - 2)
            fc, fr = np.clip(col - c0, 0, 1), np.clip(row - r0, 0, 1)
            v = (arr[r0, c0] * (1 - fc) * (1 - fr) + arr[r0, c0 + 1] * fc * (1 - fr)
                 + arr[r0 + 1, c0] * (1 - fc) * fr + arr[r0 + 1, c0 + 1] * fc * fr)
            out[m] = v
        return out


def sample_points(coords: np.ndarray, step: float) -> tuple[np.ndarray, np.ndarray]:
    line = LineString(coords)
    n = max(1, math.ceil(line.length / step))
    pts = shapely.line_interpolate_point(line, np.linspace(0, line.length, n + 1))
    xy = shapely.get_coordinates(pts)
    return xy[:, 0], xy[:, 1]


def ascent_descent(z: np.ndarray, threshold: float) -> tuple[float, float]:
    ref, up, down = z[0], 0.0, 0.0
    for v in z[1:]:
        if v - ref >= threshold:
            up += v - ref
            ref = v
        elif ref - v >= threshold:
            down += ref - v
            ref = v
    return up, down


def fill_nan(z: np.ndarray) -> np.ndarray | None:
    ok = ~np.isnan(z)
    if not ok.any():
        return None
    if ok.all():
        return z
    idx = np.arange(len(z))
    return np.interp(idx, idx[ok], z[ok]).astype(np.float32)


def compute(edges: list[dict], reuse: dict, dem: Dem, step: float, threshold: float) -> dict:
    """Sets ascent_m, descent_m, elevation_m and _samples (x, y) on each edge."""
    todo = []
    for e in edges:
        e["_samples"] = sample_points(e["coords"], step)
        old = reuse.get(e["geom_hash"])
        if old:
            e["ascent_m"], e["descent_m"], e["elevation_m"] = old
        else:
            todo.append(e)
    tiles = set()
    for e in todo:
        x, y = e["_samples"]
        tiles.update(zip(np.floor(x / TILE_M).astype(int).tolist(), np.floor(y / TILE_M).astype(int).tolist()))
    log(f"elevation: {len(edges) - len(todo)} edges reused, {len(todo)} to compute, {len(tiles)} tiles")
    dem.prefetch(tiles)
    missing = 0
    for e in todo:
        z = fill_nan(dem.sample(*e["_samples"]))
        if z is None:
            e["ascent_m"] = e["descent_m"] = e["elevation_m"] = None
            missing += 1
            continue
        up, down = ascent_descent(z, threshold)
        e["ascent_m"], e["descent_m"] = round(up, 1), round(down, 1)
        e["elevation_m"] = [round(float(v), 1) for v in z]
    stats = {"reused": len(edges) - len(todo), "computed": len(todo), "tiles": len(tiles),
             "tiles_downloaded": dem.fetched, "edges_without_elevation": missing}
    log(f"elevation: {stats}")
    return stats
