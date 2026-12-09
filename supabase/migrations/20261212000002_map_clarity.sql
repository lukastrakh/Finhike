-- Clearer map (decision 9.12.2026): zoom rules per category group,
-- clusters only where places are really dense, national parks as their own
-- tile layer, the "on this area" list and the place card of /kartta.
-- Tunable values come from config/app-config.ts (map section) as arguments.

drop function if exists public.places_tile(integer, integer, integer, text[], integer, integer);

-- Vector tile of active places, layer "places". Overnight categories appear
-- from p_overnight_min_zoom, the others from p_other_min_zoom. Below
-- p_cluster_max_zoom places closer than p_cluster_radius tile units (extent
-- 4096) to at least p_cluster_min_points - 1 others form a cluster (DBSCAN);
-- everything else stays a single point. Properties: id, category (most
-- common in a cluster), name, count.
create or replace function public.places_tile(
  p_z integer,
  p_x integer,
  p_y integer,
  p_categories text[],
  p_overnight_categories text[],
  p_overnight_min_zoom integer,
  p_other_min_zoom integer,
  p_cluster_max_zoom integer,
  p_cluster_radius integer,
  p_cluster_min_points integer
)
returns bytea
language sql
stable
parallel safe
set search_path = ''
as $$
  with bounds as (
    select e as e3857, extensions.st_transform(e, 4326) as e4326
    from extensions.st_tileenvelope(p_z, p_x, p_y) as e
  ),
  pts as (
    select
      p.id::text as id,
      p.category,
      p.name,
      extensions.st_asmvtgeom(extensions.st_transform(p.geom, 3857), b.e3857, 4096, 0, true) as g
    from public.places p, bounds b
    where p.status = 'active'
      and p.category = any (p_categories)
      and p.geom operator(extensions.&&) b.e4326
      and p_z >= case when p.category = any (p_overnight_categories) then p_overnight_min_zoom else p_other_min_zoom end
  ),
  clustered as (
    select
      pts.*,
      case
        when p_z < p_cluster_max_zoom
          then extensions.st_clusterdbscan(g, eps => p_cluster_radius, minpoints => p_cluster_min_points) over ()
      end as cid
    from pts
    where g is not null
  ),
  feats as (
    select g, id, category, name, 1 as count
    from clustered
    where cid is null
    union all
    select
      extensions.st_centroid(extensions.st_collect(g)),
      null,
      mode() within group (order by category),
      null,
      count(*)::integer
    from clustered
    where cid is not null
    group by cid
  )
  select extensions.st_asmvt(feats, 'places', 4096, 'g') from feats;
$$;

-- Vector tile of national parks: layer "parks" (simplified polygons) and
-- layer "park_labels" (one point inside each park, with its name and area
-- in km² so bigger parks win label collisions).
create or replace function public.parks_tile(
  p_z integer,
  p_x integer,
  p_y integer,
  p_simplify_px real
)
returns bytea
language sql
stable
parallel safe
set search_path = ''
as $$
  with bounds as (
    select
      e as e3857,
      extensions.st_transform(e, 4326) as e4326,
      (extensions.st_xmax(e) - extensions.st_xmin(e)) / 512.0 * p_simplify_px as tolerance
    from extensions.st_tileenvelope(p_z, p_x, p_y) as e
  ),
  parks as (
    select a.source_key, a.name, a.geom
    from public.protected_areas a, bounds b
    where a.kind = 'national_park'
      and a.geom operator(extensions.&&) b.e4326
  ),
  shapes as (
    select
      p.name,
      extensions.st_asmvtgeom(
        extensions.st_simplifypreservetopology(extensions.st_transform(p.geom, 3857), b.tolerance),
        b.e3857, 4096, 64, true
      ) as g
    from parks p, bounds b
  ),
  labels as (
    select
      p.name,
      round(extensions.st_area(p.geom::extensions.geography) / 1e6)::integer as area_km2,
      extensions.st_asmvtgeom(
        extensions.st_transform(extensions.st_pointonsurface(p.geom), 3857), b.e3857, 4096, 0, true
      ) as g
    from parks p, bounds b
    where p.name is not null
  )
  select
    coalesce((select extensions.st_asmvt(s, 'parks', 4096, 'g') from shapes s where s.g is not null), ''::bytea)
    || coalesce((select extensions.st_asmvt(l, 'park_labels', 4096, 'g') from labels l where l.g is not null), ''::bytea);
$$;

-- Municipality of a place: its own (Lipas) or the nearest Lipas place's
-- within p_within_m metres. NULL if none.
create or replace function public.place_municipality(p_geom extensions.geometry, p_own text, p_within_m real)
returns text
language sql
stable
parallel safe
set search_path = ''
as $$
  select coalesce(
    p_own,
    (
      select q.attributes ->> 'municipality'
      from public.places q
      where q.status = 'active'
        and q.attributes ? 'municipality'
        and extensions.st_dwithin(q.geom, p_geom, p_within_m / 111320.0 / cos(radians(extensions.st_y(p_geom))))
      order by q.geom operator(extensions.<->) p_geom
      limit 1
    )
  );
$$;

-- Places of the given categories inside a bounding box, nearest to the map
-- centre first: { total, items: [{ id, category, name, municipality,
-- distance_m, lon, lat }] }.
create or replace function public.places_in_view(
  p_west real,
  p_south real,
  p_east real,
  p_north real,
  p_center_lon real,
  p_center_lat real,
  p_categories text[],
  p_limit integer,
  p_municipality_within_m real
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with box as (
    select
      extensions.st_makeenvelope(p_west, p_south, p_east, p_north, 4326) as env,
      extensions.st_setsrid(extensions.st_makepoint(p_center_lon, p_center_lat), 4326) as center
  ),
  inside as (
    select p.id, p.category, p.name, p.geom, p.attributes ->> 'municipality' as own_municipality
    from public.places p, box b
    where p.status = 'active'
      and p.category = any (p_categories)
      and p.geom operator(extensions.&&) b.env
  ),
  nearest as (
    select i.*, extensions.st_distance(i.geom::extensions.geography, b.center::extensions.geography) as d
    from inside i, box b
    order by i.geom operator(extensions.<->) b.center
    limit p_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from inside),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', n.id,
          'category', n.category,
          'name', n.name,
          'municipality', public.place_municipality(n.geom, n.own_municipality, p_municipality_within_m),
          'distance_m', round(n.d),
          'lon', extensions.st_x(n.geom),
          'lat', extensions.st_y(n.geom)
        )
        order by n.d
      )
      from nearest n
    ), '[]'::jsonb)
  );
$$;

-- What the /kartta place card shows: { id, category, name, municipality,
-- source, lon, lat, parking_m, route: { id, name } | null }. The route is the
-- nearest official route within p_route_within_m metres. NULL if not active.
create or replace function public.place_card(
  p_id uuid,
  p_route_within_m real,
  p_municipality_within_m real
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'category', p.category,
    'name', p.name,
    'municipality', public.place_municipality(p.geom, p.attributes ->> 'municipality', p_municipality_within_m),
    'source', p.source,
    'lon', extensions.st_x(p.geom),
    'lat', extensions.st_y(p.geom),
    'parking_m', round(p.nearest_parking_m),
    'route', (
      select jsonb_build_object('id', r.id, 'name', r.name)
      from public.official_routes r
      where r.status = 'active'
        and extensions.st_dwithin(
          r.geom, p.geom,
          p_route_within_m / 111320.0 / cos(radians(extensions.st_y(p.geom)))
        )
        and extensions.st_dwithin(r.geom::extensions.geography, p.geom::extensions.geography, p_route_within_m)
      order by r.geom operator(extensions.<->) p.geom
      limit 1
    )
  )
  from public.places p
  where p.id = p_id and p.status = 'active';
$$;

revoke all on function public.places_tile(integer, integer, integer, text[], text[], integer, integer, integer, integer, integer) from public;
revoke all on function public.parks_tile(integer, integer, integer, real) from public;
revoke all on function public.place_municipality(extensions.geometry, text, real) from public;
revoke all on function public.places_in_view(real, real, real, real, real, real, text[], integer, real) from public;
revoke all on function public.place_card(uuid, real, real) from public;

grant execute on function public.places_tile(integer, integer, integer, text[], text[], integer, integer, integer, integer, integer)
  to anon, authenticated, service_role;
grant execute on function public.parks_tile(integer, integer, integer, real) to anon, authenticated, service_role;
grant execute on function public.place_municipality(extensions.geometry, text, real) to anon, authenticated, service_role;
grant execute on function public.places_in_view(real, real, real, real, real, real, text[], integer, real)
  to anon, authenticated, service_role;
grant execute on function public.place_card(uuid, real, real) to anon, authenticated, service_role;
