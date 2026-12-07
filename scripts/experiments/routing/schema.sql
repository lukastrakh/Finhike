-- Routing experiment (SPEC.md phase 1, step 2). Throwaway schema, not a
-- migration: the final path_edges design is decided after this experiment.
-- Not exposed through the Data API (only `public` is), but RLS + revokes are
-- still applied per project convention.

create schema if not exists routing_experiment;
revoke all on schema routing_experiment from anon, authenticated;

drop table if exists routing_experiment.edges_staging;
create unlogged table routing_experiment.edges_staging (
  id bigint,
  osm_way_id bigint,
  source bigint,
  target bigint,
  length_m real,
  terrain_class text,
  osm_tags jsonb,
  wkt text
);

drop table if exists routing_experiment.path_edges cascade;
-- Mirrors SPEC's path_edges (ascent/descent come from the elevation model in step 3).
create table routing_experiment.path_edges (
  id integer primary key,
  osm_way_id bigint not null,
  source bigint not null,
  target bigint not null,
  length_m real not null,
  ascent_m real,
  descent_m real,
  terrain_class text not null check (terrain_class in ('road', 'marked_trail', 'path', 'rough')),
  paved boolean not null default false,
  osm_tags jsonb,
  geom extensions.geometry(LineString, 4326) not null
);

drop table if exists routing_experiment.points;
create table routing_experiment.points (
  id text primary key,
  kind text not null,
  name text,
  geom extensions.geometry(Point, 4326) not null,
  vertex_id bigint,
  snap_distance_m real
);

alter table routing_experiment.path_edges enable row level security;
alter table routing_experiment.points enable row level security;
revoke all on all tables in schema routing_experiment from anon, authenticated;
grant usage on schema routing_experiment to service_role;
grant select on all tables in schema routing_experiment to service_role;
