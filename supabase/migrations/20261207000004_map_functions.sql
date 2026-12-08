-- Map and place page read functions (SPEC phase 1, step 4).
--
-- All functions are SECURITY INVOKER: they read only public tables whose RLS
-- policies already expose active rows to anon/authenticated. Tunable values
-- (cluster zoom, cell size, simplification, search radius) come from
-- config/app-config.ts (map section) as arguments, never hard-coded here.

-- Vector tile (MVT) of active places, layer "places".
-- Below p_cluster_max_zoom places are grouped into grid cells of
-- p_cluster_cell tile units (tile extent 4096); a cell with one place keeps
-- its id and name. Properties: id, category (most common in the cell), name, count.
create or replace function public.places_tile(
  p_z integer,
  p_x integer,
  p_y integer,
  p_categories text[],
  p_cluster_max_zoom integer,
  p_cluster_cell integer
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
  ),
  feats as (
    select g, id, category, name, 1 as count
    from pts
    where p_z >= p_cluster_max_zoom and g is not null
    union all
    select
      extensions.st_centroid(extensions.st_collect(g)),
      case when count(*) = 1 then min(id) end,
      mode() within group (order by category),
      case when count(*) = 1 then min(name) end,
      count(*)::integer
    from pts
    where p_z < p_cluster_max_zoom and g is not null
    group by extensions.st_snaptogrid(g, p_cluster_cell)
  )
  select extensions.st_asmvt(feats, 'places', 4096, 'g') from feats;
$$;

-- Vector tile of active official (Lipas) routes, layer "routes".
-- p_simplify_px: Douglas-Peucker tolerance in screen pixels (512 px tiles).
create or replace function public.routes_tile(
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
  feats as (
    select
      r.id::text as id,
      r.name,
      r.route_type,
      extensions.st_asmvtgeom(
        extensions.st_simplify(extensions.st_transform(r.geom, 3857), b.tolerance),
        b.e3857, 4096, 64, true
      ) as g
    from public.official_routes r, bounds b
    where r.status = 'active'
      and r.geom operator(extensions.&&) b.e4326
  )
  select extensions.st_asmvt(feats, 'routes', 4096, 'g') from feats where g is not null;
$$;

-- Everything the place page (/kohteet/[id]) shows, as one JSON object:
-- the place, the protected area it lies in, its nearest parking and the
-- official routes within p_routes_within_m metres. NULL if not active.
create or replace function public.place_details(
  p_id uuid,
  p_routes_within_m real,
  p_routes_limit integer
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
    'description', p.description,
    'source', p.source,
    'source_refs', to_jsonb(p.source_refs),
    'attributes', p.attributes,
    'lon', extensions.st_x(p.geom),
    'lat', extensions.st_y(p.geom),
    'near_water_m', p.near_water_m,
    'in_protected_area', p.in_protected_area,
    'updated_at', p.updated_at,
    'protected_area', (
      select jsonb_build_object('name', a.name, 'kind', a.kind)
      from public.protected_areas a
      where extensions.st_intersects(a.geom, p.geom)
      order by case a.kind when 'national_park' then 0 when 'strict_reserve' then 1 else 2 end
      limit 1
    ),
    'parking', (
      select jsonb_build_object(
        'id', q.id,
        'name', q.name,
        'distance_m', p.nearest_parking_m,
        'lon', extensions.st_x(q.geom),
        'lat', extensions.st_y(q.geom)
      )
      from public.places q
      where q.id = p.nearest_parking_id and q.status = 'active'
    ),
    'routes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id, 'name', r.name, 'route_type', r.route_type,
          'length_m', r.length_m, 'distance_m', round(r.d)
        )
        order by r.d
      )
      from (
        select r.id, r.name, r.route_type, r.length_m,
          extensions.st_distance(r.geom::extensions.geography, p.geom::extensions.geography) as d
        from public.official_routes r
        where r.status = 'active'
          -- Index-friendly prefilter in degrees (a superset: a degree of
          -- longitude is shorter than a degree of latitude in Finland).
          and extensions.st_dwithin(
            r.geom, p.geom,
            p_routes_within_m / 111320.0 / cos(radians(extensions.st_y(p.geom)))
          )
        order by d
        limit p_routes_limit
      ) r
      where r.d <= p_routes_within_m
    ), '[]'::jsonb)
  )
  from public.places p
  where p.id = p_id and p.status = 'active';
$$;

revoke all on function public.places_tile(integer, integer, integer, text[], integer, integer) from public;
revoke all on function public.routes_tile(integer, integer, integer, real) from public;
revoke all on function public.place_details(uuid, real, integer) from public;

grant execute on function public.places_tile(integer, integer, integer, text[], integer, integer)
  to anon, authenticated, service_role;
grant execute on function public.routes_tile(integer, integer, integer, real)
  to anon, authenticated, service_role;
grant execute on function public.place_details(uuid, real, integer)
  to anon, authenticated, service_role;
