"""Municipality boundaries (Statistics Finland WFS, CC BY 4.0) into public.municipalities.

Used by run.py (before places are written) and standalone:

  set -a; . ./.env.local; set +a
  npx tsx --env-file=.env.local scripts/import/print-config.ts > data/import/config.json
  .venv/bin/python -I scripts/import/municipalities.py [--config data/import/config.json]

Then `select public.update_municipalities()` re-labels places and official routes.
"""

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # python -I drops the script dir

import shapely  # noqa: E402

from common import log, wfs_fetch_all  # noqa: E402


def fetch(cfg: dict) -> list[tuple[str, str, str]]:
    """(code, name_fi, EWKT MultiPolygon) per municipality."""
    mc = cfg["app"]["import"]["municipalities"]
    feats = json.loads(wfs_fetch_all(mc["wfsUrl"], mc["layer"], "kunta"))["features"]
    rows = []
    for f in feats:
        p, g = f["properties"], f.get("geometry")
        if not g or not p.get("kunta") or not p.get("nimi"):
            continue
        geom = shapely.make_valid(shapely.geometry.shape(g))
        polys = []
        for x in getattr(geom, "geoms", [geom]):
            if x.geom_type == "Polygon":
                polys.append(x)
            elif x.geom_type == "MultiPolygon":
                polys.extend(x.geoms)
        if polys:
            rows.append((p["kunta"], p["nimi"], "SRID=4326;" + shapely.to_wkt(shapely.MultiPolygon(polys),
                                                                              rounding_precision=6, trim=True)))
    if len(rows) < mc["minCount"]:
        raise RuntimeError(f"municipalities: only {len(rows)} features (< {mc['minCount']}), not writing")
    log(f"municipalities: {len(rows)} downloaded")
    return rows


def upsert(cur, rows: list[tuple[str, str, str]]) -> None:
    """Replace the table contents (inside the caller's transaction)."""
    cur.execute("delete from public.municipalities")
    cur.executemany("insert into public.municipalities (code, name_fi, geom) values (%s, %s, %s::extensions.geometry)",
                    rows)


def load(conn, cfg: dict) -> int:
    rows = fetch(cfg)
    with conn.transaction(), conn.cursor() as cur:
        upsert(cur, rows)
    return len(rows)


def main() -> int:
    import db

    ap = argparse.ArgumentParser()
    ap.add_argument("--config", type=Path, default=Path("data/import/config.json"))
    args = ap.parse_args()
    cfg = json.loads(args.config.read_text())
    conn = db.connect(os.environ["DATABASE_URL"])
    n = load(conn, cfg)
    conn.close()
    log(f"municipalities: {n} written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
