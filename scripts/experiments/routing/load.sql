-- Load CSVs produced by extract_edges.py. Run from the repo root with:
--   psql "$DATABASE_URL" -v edges=<edges.csv> -v points=<points.csv> -f scripts/experiments/routing/load.sql
\set ON_ERROR_STOP on
\timing on

truncate routing_experiment.edges_staging;
\set copy_edges '\\copy routing_experiment.edges_staging from ' :'edges' ' with (format csv)'
:copy_edges

insert into routing_experiment.path_edges (id, osm_way_id, source, target, length_m, terrain_class, paved, osm_tags, geom)
select id, osm_way_id, source, target, length_m, terrain_class, coalesce((osm_tags ->> 'paved')::boolean, false), osm_tags,
       extensions.st_geomfromtext(wkt, 4326)
from routing_experiment.edges_staging;
drop table routing_experiment.edges_staging;

create temp table points_staging (id text, kind text, name text, lon double precision, lat double precision);
\set copy_points '\\copy points_staging from ' :'points' ' with (format csv)'
:copy_points
insert into routing_experiment.points (id, kind, name, geom)
select id, kind, nullif(name, ''), extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)
from points_staging
on conflict (id) do nothing;

create index path_edges_geom_idx on routing_experiment.path_edges using gist (geom);
create index points_geom_idx on routing_experiment.points using gist (geom);

-- Vertex table for snapping points to the graph (start/end coordinates of edges).
drop table if exists routing_experiment.vertices;
create table routing_experiment.vertices as
select distinct on (id) id, geom from (
  select source as id, extensions.st_startpoint(geom) as geom from routing_experiment.path_edges
  union all
  select target, extensions.st_endpoint(geom) from routing_experiment.path_edges
) v;
alter table routing_experiment.vertices add primary key (id);
create index vertices_geom_idx on routing_experiment.vertices using gist (geom);
alter table routing_experiment.vertices enable row level security;
revoke all on routing_experiment.vertices from anon, authenticated;

-- Snap points to the nearest vertex (KNN on the GiST index).
update routing_experiment.points p
set vertex_id = (
  select v.id from routing_experiment.vertices v
  order by v.geom operator(extensions.<->) p.geom limit 1
);
update routing_experiment.points p
set snap_distance_m = extensions.st_distance(p.geom::extensions.geography, v.geom::extensions.geography)
from routing_experiment.vertices v
where v.id = p.vertex_id;

analyze routing_experiment.path_edges;
analyze routing_experiment.vertices;
analyze routing_experiment.points;
