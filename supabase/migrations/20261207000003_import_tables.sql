-- Tables written by the weekly import (SPEC.md, "Datalähteet, tuonti ja
-- päivitys" and "Tietomalli"): places, routing graph, official routes,
-- protected areas and the import log.
--
-- Writes happen only in the import (scripts/import, service role over
-- DATABASE_URL). Public map data (places, official routes, protected areas)
-- is readable by everyone; the routing graph and the import log are
-- server-only.

-- places --------------------------------------------------------------------

create table public.places (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in (
    'lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'campfire',
    'camp_site', 'viewpoint', 'parking', 'toilet', 'water'
  )),
  name text,
  geom extensions.geometry(Point, 4326) not null,
  description text,
  source text not null check (source in ('lipas', 'osm')),
  -- Every source id merged into this place, e.g. {lipas:620694, osm:n123}.
  -- Used to keep the same row (and its reviews) across imports.
  source_refs text[] not null check (cardinality(source_refs) > 0),
  attributes jsonb not null default '{}'::jsonb,
  near_water_m real,
  in_protected_area boolean not null default false,
  nearest_parking_id uuid references public.places (id) on delete set null,
  nearest_parking_m real,
  -- Routing graph vertex (overnight sites joined by a connector, parkings
  -- used as start points). Graph ids change every import; refreshed each run.
  vertex_id bigint,
  vertex_distance_m real,
  sponsored boolean not null default false,
  status text not null default 'active' check (status in ('active', 'removed')),
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz
);

create index places_geom_idx on public.places using gist (geom);
create index places_source_refs_idx on public.places using gin (source_refs);
create index places_category_idx on public.places (category) where status = 'active';

comment on table public.places is 'Shelters, huts, campfires, parkings etc. from Lipas and OSM (weekly import).';

alter table public.places enable row level security;
revoke all on table public.places from anon, authenticated;
grant select on table public.places to anon, authenticated;
grant select, insert, update, delete on table public.places to service_role;

create policy places_public_read on public.places
  for select to anon, authenticated
  using (status = 'active');

-- official_routes -----------------------------------------------------------

create table public.official_routes (
  id uuid primary key default gen_random_uuid(),
  lipas_id integer not null unique,
  name text,
  geom extensions.geometry(MultiLineString, 4326) not null,
  length_m real not null,
  route_type text not null,
  type_code integer not null,
  description text,
  attributes jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'removed')),
  updated_at timestamptz not null default now()
);

create index official_routes_geom_idx on public.official_routes using gist (geom);

comment on table public.official_routes is 'Marked routes from Lipas (weekly import).';

alter table public.official_routes enable row level security;
revoke all on table public.official_routes from anon, authenticated;
grant select on table public.official_routes to anon, authenticated;
grant select, insert, update, delete on table public.official_routes to service_role;

create policy official_routes_public_read on public.official_routes
  for select to anon, authenticated
  using (status = 'active');

-- protected_areas -----------------------------------------------------------

create table public.protected_areas (
  source_key text primary key,
  name text,
  kind text not null check (kind in ('national_park', 'strict_reserve', 'nature_reserve')),
  type_code text,
  type_name text,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  updated_at timestamptz not null default now()
);

create index protected_areas_geom_idx on public.protected_areas using gist (geom);

comment on table public.protected_areas is 'SYKE nature protection areas (state and private land), simplified.';

alter table public.protected_areas enable row level security;
revoke all on table public.protected_areas from anon, authenticated;
grant select on table public.protected_areas to anon, authenticated;
grant select, insert, update, delete on table public.protected_areas to service_role;

create policy protected_areas_public_read on public.protected_areas
  for select to anon, authenticated
  using (true);

-- routing graph -------------------------------------------------------------
-- Marked routes (Lipas + OSM route=hiking|foot) plus connectors to overnight
-- sites. Replaced as a whole on every import.

create table public.path_vertices (
  id bigint primary key,
  geom extensions.geometry(Point, 4326) not null
);

create index path_vertices_geom_idx on public.path_vertices using gist (geom);

create table public.path_edges (
  id integer primary key,
  source_vertex bigint not null references public.path_vertices (id),
  target_vertex bigint not null references public.path_vertices (id),
  geom extensions.geometry(LineString, 4326) not null,
  length_m real not null,
  ascent_m real,
  descent_m real,
  -- Elevation samples along the edge every import.elevationSampleM metres
  -- (first and last point included), for elevation profiles.
  elevation_m real[],
  terrain_class text not null check (terrain_class in ('marked_trail', 'connector')),
  source text not null check (source in ('lipas_route', 'osm', 'connector')),
  -- Share of the edge within scoring.nearWaterM of water / inside a protected area.
  near_water_share real,
  protected_share real,
  -- Hash of the stored geometry: elevation is reused for unchanged edges.
  geom_hash text not null
);

create index path_edges_geom_idx on public.path_edges using gist (geom);
create index path_edges_source_idx on public.path_edges (source_vertex);
create index path_edges_target_idx on public.path_edges (target_vertex);
create index path_edges_hash_idx on public.path_edges (geom_hash);

comment on table public.path_edges is 'Routing graph edges (pgRouting), rebuilt by the weekly import.';

alter table public.path_vertices enable row level security;
alter table public.path_edges enable row level security;
revoke all on table public.path_vertices, public.path_edges from anon, authenticated;
grant select, insert, update, delete, truncate on table public.path_vertices, public.path_edges to service_role;
-- No policies: the graph is read only by server-side search functions.

-- import_runs ---------------------------------------------------------------

create table public.import_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  stats jsonb not null default '{}'::jsonb,
  db_size_mb real,
  errors jsonb not null default '[]'::jsonb
);

comment on table public.import_runs is 'One row per weekly import run: counts, changes, errors, database size.';

alter table public.import_runs enable row level security;
revoke all on table public.import_runs from anon, authenticated;
grant select, insert, update, delete on table public.import_runs to service_role;
-- No policies: server-only (admin view in phase 2 goes through the server).
