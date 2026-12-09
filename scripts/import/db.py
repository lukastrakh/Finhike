"""Database writes for the import. Everything is written in one transaction."""

import psycopg
from psycopg.types.json import Jsonb

from common import log


def connect(url: str) -> psycopg.Connection:
    return psycopg.connect(url, autocommit=False, prepare_threshold=None)


def start_run(url: str) -> int:
    with psycopg.connect(url, autocommit=True) as c:
        return c.execute("insert into public.import_runs default values returning id").fetchone()[0]


def finish_run(url: str, run_id: int, status: str, stats: dict, errors: list, db_size_mb: float | None) -> None:
    with psycopg.connect(url, autocommit=True) as c:
        c.execute(
            "update public.import_runs set finished_at = now(), status = %s, stats = %s, errors = %s, db_size_mb = %s"
            " where id = %s",
            (status, Jsonb(stats), Jsonb(errors), db_size_mb, run_id),
        )


def refresh_scores(url: str, app_cfg: dict) -> dict:
    """Score distribution over official routes + cleanup of expired generated routes (SQL function)."""
    with psycopg.connect(url, autocommit=True) as c:
        c.execute("set statement_timeout = 0")
        return c.execute("select public.refresh_score_distribution(%s)", (Jsonb(app_cfg),)).fetchone()[0]


def db_size_mb(url: str) -> float:
    with psycopg.connect(url, autocommit=True) as c:
        return round(c.execute("select pg_database_size(current_database()) / 1e6").fetchone()[0], 1)


def previous_counts(conn) -> dict:
    row = conn.execute("""
        select
          (select count(*) from public.places where status = 'active'
             and exists (select 1 from unnest(source_refs) r where r like 'lipas:%')),
          (select count(*) from public.places where status = 'active'
             and exists (select 1 from unnest(source_refs) r where r like 'osm:%')),
          (select count(*) from public.official_routes where status = 'active'),
          (select count(*) from public.protected_areas),
          (select count(*) from public.path_edges),
          (select count(*) from public.osm_routes)
    """).fetchone()
    conn.rollback()
    return dict(zip(["lipas_places", "osm_places", "official_routes", "protected_areas", "path_edges", "osm_routes"],
                    row))


def load_reuse(conn) -> dict:
    rows = conn.execute("select geom_hash, ascent_m, descent_m, elevation_m from public.path_edges"
                        " where elevation_m is not null").fetchall()
    conn.rollback()
    return {h: (a, d, z) for h, a, d, z in rows}


def _copy(cur, sql: str, rows) -> int:
    n = 0
    with cur.copy(sql) as cp:
        for r in rows:
            cp.write_row(r)
            n += 1
    return n


def write_all(conn, places: list[dict], routes: list[dict], protected: list[dict], vertices: list, edges: list,
              wild_spots: list, osm_routes: list) -> dict:
    stats: dict = {}
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("set local statement_timeout = 0")

        # Routing graph: replaced as a whole.
        cur.execute("truncate public.wild_camp_spots, public.path_edges, public.path_vertices")
        _copy(cur, "copy public.path_vertices (id, geom) from stdin", vertices)
        _copy(cur, """copy public.path_edges (id, source_vertex, target_vertex, geom, length_m, ascent_m, descent_m,
                      elevation_m, terrain_class, source, near_water_share, protected_share, road_share,
                      settlement_m, road_crossings, geom_hash) from stdin""",
              edges)
        _copy(cur, "copy public.wild_camp_spots (vertex_id, geom, near_water_m) from stdin", wild_spots)

        # Protected areas: replaced as a whole.
        cur.execute("truncate public.protected_areas")
        _copy(cur, "copy public.protected_areas (source_key, name, kind, type_code, type_name, geom) from stdin",
              ((p["source_key"], p["name"], p["kind"], p["type_code"], p["type_name"], p["ewkt"]) for p in protected))

        # OSM route relations (map layer): replaced as a whole.
        cur.execute("truncate public.osm_routes")
        stats["osm_routes"] = _copy(cur, "copy public.osm_routes (osm_id, name, route, geom, length_m) from stdin",
                                    osm_routes)

        # Official routes: upsert by Lipas id, mark missing ones removed.
        cur.execute("""create temp table stage_routes (lipas_id int, name text, geom extensions.geometry,
                       length_m real, route_type text, type_code int, description text, attributes jsonb)
                       on commit drop""")
        _copy(cur, "copy stage_routes from stdin",
              ((r["lipas_id"], r["name"], r["ewkt"], r["length_m"], r["route_type"], r["type_code"], r["description"],
                Jsonb(r["attributes"])) for r in routes))
        cur.execute("""
            insert into public.official_routes as o (lipas_id, name, geom, length_m, route_type, type_code, description, attributes)
            select lipas_id, name, extensions.st_multi(geom), length_m, route_type, type_code, description, attributes
            from stage_routes
            on conflict (lipas_id) do update set name = excluded.name, geom = excluded.geom, length_m = excluded.length_m,
              route_type = excluded.route_type, type_code = excluded.type_code, description = excluded.description,
              attributes = excluded.attributes, status = 'active', updated_at = now()
            where (o.name, o.geom, o.length_m, o.route_type, o.type_code, o.description, o.attributes, o.status)
                  is distinct from (excluded.name, excluded.geom, excluded.length_m, excluded.route_type,
                                    excluded.type_code, excluded.description, excluded.attributes, 'active')""")
        stats["official_routes_upserted"] = cur.rowcount
        cur.execute("""update public.official_routes set status = 'removed', updated_at = now()
                       where status = 'active' and lipas_id not in (select lipas_id from stage_routes)""")
        stats["official_routes_removed"] = cur.rowcount

        # Places: match existing rows by any shared source ref so ids (and future reviews) survive.
        cur.execute("""create temp table stage_places (idx int primary key, category text, name text,
                       geom extensions.geometry, description text, source text, source_refs text[], attributes jsonb,
                       near_water_m real, in_protected_area boolean, nearest_parking_idx int, nearest_parking_m real,
                       vertex_id bigint, vertex_distance_m real, place_id uuid) on commit drop""")
        _copy(cur, """copy stage_places (idx, category, name, geom, description, source, source_refs, attributes,
                      near_water_m, in_protected_area, nearest_parking_idx, nearest_parking_m, vertex_id,
                      vertex_distance_m) from stdin""",
              ((i, p["category"], p["name"], f"SRID=4326;POINT({p['lon']:.7f} {p['lat']:.7f})", p["description"],
                p["source"], p["refs"], Jsonb(p["attributes"]), p["near_water_m"], p["in_protected_area"],
                p["nearest_parking_idx"], p["nearest_parking_m"], p.get("vertex_id"), p.get("vertex_distance_m"))
               for i, p in enumerate(places)))
        cur.execute("""
            with c as (
              select s.idx, p.id,
                     row_number() over (partition by s.idx order by (p.source = 'lipas') desc, p.first_seen_at, p.id) rs,
                     row_number() over (partition by p.id order by (s.source = 'lipas') desc, s.idx) rp
              from stage_places s join public.places p on p.source_refs && s.source_refs)
            update stage_places s set place_id = c.id from c where c.idx = s.idx and c.rs = 1 and c.rp = 1""")
        cur.execute("""
            update public.places p set category = s.category, name = s.name, geom = s.geom, description = s.description,
              source = s.source, source_refs = s.source_refs, attributes = s.attributes, status = 'active',
              removed_at = null, updated_at = now()
            from stage_places s
            where p.id = s.place_id
              and (p.category, p.name, p.geom, p.description, p.source, p.source_refs, p.attributes, p.status)
                  is distinct from (s.category, s.name, s.geom, s.description, s.source, s.source_refs, s.attributes, 'active')""")
        stats["places_changed"] = cur.rowcount
        cur.execute("update stage_places set place_id = gen_random_uuid() where place_id is null")
        cur.execute("""
            insert into public.places (id, category, name, geom, description, source, source_refs, attributes)
            select place_id, category, name, geom, description, source, source_refs, attributes
            from stage_places s where not exists (select 1 from public.places p where p.id = s.place_id)""")
        stats["places_added"] = cur.rowcount
        cur.execute("""
            update public.places p set near_water_m = s.near_water_m, in_protected_area = s.in_protected_area,
              nearest_parking_id = pk.place_id, nearest_parking_m = s.nearest_parking_m,
              vertex_id = s.vertex_id, vertex_distance_m = s.vertex_distance_m
            from stage_places s left join stage_places pk on pk.idx = s.nearest_parking_idx
            where p.id = s.place_id
              and (p.near_water_m, p.in_protected_area, p.nearest_parking_id, p.nearest_parking_m, p.vertex_id,
                   p.vertex_distance_m)
                  is distinct from (s.near_water_m, s.in_protected_area, pk.place_id, s.nearest_parking_m, s.vertex_id,
                                    s.vertex_distance_m)""")
        cur.execute("""
            update public.places set status = 'removed', removed_at = now(), updated_at = now(), vertex_id = null
            where status = 'active' and id not in (select place_id from stage_places)""")
        stats["places_removed"] = cur.rowcount
        cur.execute("analyze public.places; analyze public.path_edges; analyze public.path_vertices;"
                    " analyze public.wild_camp_spots;"
                    " analyze public.official_routes; analyze public.protected_areas; analyze public.osm_routes")
    log(f"db: {stats}")
    return stats
