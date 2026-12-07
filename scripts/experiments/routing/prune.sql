-- Drop small disconnected components (islands that cannot form routes) and
-- re-snap points to the remaining graph. Run after load.sql.
--   psql "$DATABASE_URL" -v min_vertices=200 -f scripts/experiments/routing/prune.sql
\set ON_ERROR_STOP on
\timing on
set search_path = routing_experiment, extensions, public;
set statement_timeout = 0;

create temp table cc as
select * from pgr_connectedComponents(
  'select id, source, target, length_m as cost, length_m as reverse_cost from path_edges');
create temp table comp as select component, count(*) as n from cc group by component;

select count(*) filter (where n < :min_vertices) as small_components,
       sum(n) filter (where n < :min_vertices) as vertices_removed,
       sum(n) as vertices_total
from comp;

delete from path_edges e
using cc, comp
where cc.node = e.source and comp.component = cc.component and comp.n < :min_vertices;

-- Rebuild the vertex table from the remaining edges (faster than anti-join delete).
truncate vertices;
insert into vertices (id, geom)
select distinct on (id) id, geom from (
  select source as id, st_startpoint(geom) as geom from path_edges
  union all
  select target, st_endpoint(geom) from path_edges
) v;

update points p
set vertex_id = (
  select v.id from vertices v order by v.geom <-> p.geom limit 1
);
update points p
set snap_distance_m = st_distance(p.geom::geography, v.geom::geography)
from vertices v
where v.id = p.vertex_id;

vacuum full path_edges;
vacuum full vertices;
analyze path_edges;
analyze vertices;
analyze points;
