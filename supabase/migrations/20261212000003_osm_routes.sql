-- OSM marked hiking/foot route relations for the map route layer
-- (decision 9.12.2026: Metsähallitus routes are mostly missing from Lipas,
-- OSM has them as route relations). Drawn next to Lipas routes; the routing
-- graph already contains the same ways. Replaced as a whole on every import.
-- Source: © OpenStreetMap contributors, ODbL.

create table public.osm_routes (
  osm_id bigint primary key,
  name text,
  route text not null check (route in ('hiking', 'foot')),
  geom extensions.geometry(MultiLineString, 4326) not null,
  length_m real not null,
  updated_at timestamptz not null default now()
);

create index osm_routes_geom_idx on public.osm_routes using gist (geom);

comment on table public.osm_routes is 'OSM route=hiking/foot relations (map layer only), rebuilt by the weekly import.';

alter table public.osm_routes enable row level security;
revoke all on table public.osm_routes from anon, authenticated;
grant select on table public.osm_routes to anon, authenticated;
grant select, insert, update, delete, truncate on table public.osm_routes to service_role;

create policy osm_routes_public_read on public.osm_routes
  for select to anon, authenticated
  using (true);

-- Map route layer: Lipas official routes and OSM route relations in one
-- vector tile layer "routes". Properties: id, name, source (lipas | osm).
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
  lines as (
    select r.id::text as id, r.name, 'lipas' as source, r.geom
    from public.official_routes r, bounds b
    where r.status = 'active' and r.geom operator(extensions.&&) b.e4326
    union all
    select o.osm_id::text, o.name, 'osm', o.geom
    from public.osm_routes o, bounds b
    where o.geom operator(extensions.&&) b.e4326
  ),
  feats as (
    select
      l.id,
      l.name,
      l.source,
      extensions.st_asmvtgeom(
        extensions.st_simplify(extensions.st_transform(l.geom, 3857), b.tolerance),
        b.e3857, 4096, 64, true
      ) as g
    from lines l, bounds b
  )
  select extensions.st_asmvt(feats, 'routes', 4096, 'g') from feats where g is not null;
$$;
