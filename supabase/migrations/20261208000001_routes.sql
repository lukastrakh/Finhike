-- Routes: tables, tranquility numbers on the graph, wild-camp spots and the
-- score distribution (SPEC.md "Tietomalli", "Reittien kokoamisalgoritmi",
-- "Pisteytys ja vaikeus"). The builder itself is in the next migration.

-- Graph: tranquility numbers per edge (weekly import, scripts/import/context.py)

alter table public.path_edges
  add column road_share real,        -- share of the edge within scoring.onRoadM of a road
  add column settlement_m real,      -- mean distance to buildings / residential areas, capped at scoring.settlementCapM
  add column road_crossings smallint; -- roads crossed by the edge

-- wild_camp_spots -----------------------------------------------------------
-- Candidate wild-camping points along marked routes (not in protected areas,
-- away from buildings). Replaced as a whole on every import, like the graph.

create table public.wild_camp_spots (
  vertex_id bigint primary key references public.path_vertices (id),
  geom extensions.geometry(Point, 4326) not null,
  near_water_m real
);

create index wild_camp_spots_geom_idx on public.wild_camp_spots using gist (geom);

comment on table public.wild_camp_spots is 'Wild-camping candidates on the routing graph (weekly import).';

alter table public.wild_camp_spots enable row level security;
revoke all on table public.wild_camp_spots from anon, authenticated;
grant select on table public.wild_camp_spots to anon, authenticated;
grant select, insert, update, delete, truncate on table public.wild_camp_spots to service_role;

create policy wild_camp_spots_public_read on public.wild_camp_spots
  for select to anon, authenticated
  using (true);

-- routes --------------------------------------------------------------------

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text, -- null for generated routes: the UI names them from their stages
  kind text not null check (kind in ('official', 'generated', 'curated')),
  trust_badge text not null check (trust_badge in ('official', 'generated', 'user_verified', 'editors_pick')),
  geom extensions.geometry(LineString, 4326) not null,
  length_km real not null,
  days smallint not null check (days >= 1),
  ascent_m real,
  descent_m real,
  connector_km real not null default 0, -- unmarked connector path, always shown
  difficulty text not null check (difficulty in ('easy', 'moderate', 'hard')),
  route_shape text not null check (route_shape in ('loop', 'partial_out_and_back', 'out_and_back', 'point_to_point')),
  season text not null default 'summer' check (season in ('summer', 'winter', 'both')),
  edge_reuse real, -- share of walked length on edges walked more than once
  score_computed real,
  score_subscores jsonb, -- {scenery, tranquility, services, raw: {...}}
  score_final real,
  review_count integer not null default 0,
  ai_description text,
  ai_description_hash text,
  params_hash text, -- search that produced a generated route
  start_place_id uuid references public.places (id) on delete set null,
  end_place_id uuid references public.places (id) on delete set null,
  sponsored boolean not null default false,
  expires_at timestamptz, -- generated routes: kept routing.generatedRouteCacheDays
  created_at timestamptz not null default now()
);

create index routes_geom_idx on public.routes using gist (geom);
create index routes_params_hash_idx on public.routes (params_hash);
create index routes_expires_idx on public.routes (expires_at) where kind = 'generated';

comment on table public.routes is 'Official, generated (route builder, cached) and curated routes.';

create table public.route_stages (
  route_id uuid not null references public.routes (id) on delete cascade,
  day_no smallint not null check (day_no >= 1),
  geom extensions.geometry(LineString, 4326) not null,
  length_km real not null,
  ascent_m real,
  descent_m real,
  connector_km real not null default 0,
  difficulty text not null check (difficulty in ('easy', 'moderate', 'hard')),
  start_place_id uuid references public.places (id) on delete set null,
  end_place_id uuid references public.places (id) on delete set null,
  end_point extensions.geometry(Point, 4326) not null, -- also for wild camps (no place)
  overnight_type text check (overnight_type in ('hut', 'lean_to', 'camp_site', 'wild_camp')), -- null on the last day
  primary key (route_id, day_no)
);

create table public.route_places (
  route_id uuid not null references public.routes (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  km_from_start real not null,
  primary key (route_id, place_id)
);

create index route_places_place_idx on public.route_places (place_id);

alter table public.routes enable row level security;
alter table public.route_stages enable row level security;
alter table public.route_places enable row level security;
revoke all on table public.routes, public.route_stages, public.route_places from anon, authenticated;
grant select on table public.routes, public.route_stages, public.route_places to anon, authenticated;
grant select, insert, update, delete on table public.routes, public.route_stages, public.route_places to service_role;

create policy routes_public_read on public.routes
  for select to anon, authenticated using (true);
create policy route_stages_public_read on public.route_stages
  for select to anon, authenticated using (true);
create policy route_places_public_read on public.route_places
  for select to anon, authenticated using (true);

-- route_searches ------------------------------------------------------------
-- Cache of builder runs by params_hash: the same search within
-- routing.generatedRouteCacheDays returns the stored routes in the same order
-- (also when it found none).

create table public.route_searches (
  params_hash text primary key,
  params jsonb not null,
  route_ids uuid[] not null,
  timed_out boolean not null default false,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

comment on table public.route_searches is 'Route builder results by search parameters (server-side cache).';

alter table public.route_searches enable row level security;
revoke all on table public.route_searches from anon, authenticated;
grant select, insert, update, delete on table public.route_searches to service_role;
-- No policies: read and written only by the server (service role).

-- route_score_distribution --------------------------------------------------
-- Percentile breakpoints of each raw score metric over all official routes,
-- refreshed by the weekly import (refresh_score_distribution). A subscore of
-- 50 means a typical Finnish route.

create table public.route_score_distribution (
  metric text primary key,
  breakpoints real[] not null, -- values at percentiles 0, 1, …, 100
  sample_size integer not null,
  updated_at timestamptz not null default now()
);

alter table public.route_score_distribution enable row level security;
revoke all on table public.route_score_distribution from anon, authenticated;
grant select, insert, update, delete on table public.route_score_distribution to service_role;
-- No policies: used only by server-side scoring functions.
