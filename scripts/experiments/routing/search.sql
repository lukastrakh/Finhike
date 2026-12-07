-- Routing experiment: prototype of the multi-day route builder (SPEC.md,
-- "Reittien kokoamisalgoritmi") as a Postgres function, used to measure the
-- duration of one 2-night search. Not production code: scoring is a
-- placeholder (step 5), ascent is not available yet (step 3).
--
-- Simplifications vs. SPEC, documented for the report:
--  * Day-distance window is applied to the weighted ("effort") distance that
--    the graph search uses; real lengths are computed for the final routes.
--  * Only loop routes (the heaviest case: return leg + edge-reuse check).
--  * Beam width is applied per start point.

create or replace function routing_experiment.search_routes(
  p_lon double precision,
  p_lat double precision,
  p_nights int default 2,
  p_min_km real default 5,          -- config: difficulty.easy.minKmPerDay
  p_max_km real default 12,         -- config: difficulty.easy.maxKmPerDay
  p_radius_km real default 50,      -- config: routing.maxSearchRadiusKm
  p_max_starts int default 30,      -- config: routing.maxStartPoints
  p_start_candidates int default 150, -- parkings considered before the graph-reachability filter
  p_beam int default 5,             -- config: routing.beamWidth
  p_max_results int default 20,     -- config: routing.maxResults
  p_max_reuse real default 0.2,     -- config: routing.loopMaxEdgeReuse
  p_similarity real default 0.7,    -- config: routing.similarityThreshold
  p_w_marked real default 1.0,      -- config: routing.edgeWeights.*
  p_w_path real default 1.3,
  p_max_snap_m real default 300,     -- start points: parking -> start vertex on a route
  p_site_snap_m real default 1       -- sites: only those joined to the graph by a connector
)
returns table (
  route_no int,
  start_point text,
  overnight_sites text[],
  length_km numeric,
  day_km numeric[],
  marked_share numeric,
  edge_reuse numeric,
  score numeric
)
language plpgsql
set search_path = routing_experiment, extensions, public
as $$
declare
  t0 timestamptz := clock_timestamp();
  t timestamptz := clock_timestamp();
  dlat double precision := p_radius_km / 111.32;
  dlon double precision := p_radius_km / (111.32 * cos(radians(p_lat)));
  center geometry := st_setsrid(st_makepoint(p_lon, p_lat), 4326);
  maxc double precision := p_max_km * 1000;
  minc double precision := p_min_km * 1000;
  day int;
  n int;
begin
  -- 1. Subgraph within the search radius (bbox), weighted costs.
  drop table if exists _e;
  create temp table _e on commit drop as
  select e.id, e.source, e.target, e.length_m, e.terrain_class,
         e.length_m * case
           when e.terrain_class = 'marked_trail' then p_w_marked
           else p_w_path end as cost  -- connector
  from path_edges e
  where e.geom && st_makeenvelope(p_lon - dlon, p_lat - dlat, p_lon + dlon, p_lat + dlat, 4326);
  get diagnostics n = row_count;
  raise notice 'subgraph: % edges, % ms', n, round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();

  -- Overnight candidates in the area.
  drop table if exists _sites;
  create temp table _sites on commit drop as
  select p.id, p.kind, p.vertex_id, p.geom,
         case p.kind when 'wilderness_hut' then 1.0 when 'basic_hut' then 0.9
                     when 'lean_to' then 0.8 else 0.6 end as quality
  from points p
  where p.kind <> 'parking' and p.snap_distance_m <= p_site_snap_m
    and p.geom && st_makeenvelope(p_lon - dlon, p_lat - dlat, p_lon + dlon, p_lat + dlat, 4326);

  -- 2. Start points: the nearest parkings within the radius that have an
  --    overnight site within one day's distance (straight line). Plain
  --    "nearest 30 parkings" picks only city-centre car parks for a city query.
  drop table if exists _starts;
  create temp table _starts on commit drop as
  select p.id, p.vertex_id
  from points p
  where p.kind = 'parking' and p.snap_distance_m <= p_max_snap_m
    and st_dwithin(p.geom::geography, center::geography, p_radius_km * 1000)
    and exists (
      select 1 from _sites s
      where st_dwithin(s.geom::geography, p.geom::geography, maxc)
        and not st_dwithin(s.geom::geography, p.geom::geography, minc * 0.5)
    )
  order by p.geom <-> center
  limit p_start_candidates;

  -- 3. Leg matrix: effort distance between all start/site pairs that are
  --    within one day's distance as the crow flies. One pgRouting call;
  --    each Dijkstra stops once its (nearby) targets are found.
  drop table if exists _nodes;
  create temp table _nodes on commit drop as
  select distinct on (v) v, geom from (
    select s.vertex_id as v, p.geom from _starts s join points p on p.id = s.id
    union all
    select vertex_id, geom from _sites
  ) x;

  drop table if exists _mat;
  create temp table _mat on commit drop as
  with c as (
    select c.start_vid as a, c.end_vid as b, c.agg_cost
    from pgr_dijkstraCost(
      'select id, source, target, cost, cost as reverse_cost from _e',
      'select a.v as source, b.v as target from _nodes a join _nodes b
         on a.v < b.v and st_dwithin(a.geom::geography, b.geom::geography, ' || maxc || ')',
      directed => false) c
    where c.agg_cost between minc and maxc
  )
  select a, b, agg_cost from c union all select b, a, agg_cost from c;
  get diagnostics n = row_count;
  create index on _mat (a);
  raise notice 'leg matrix: % pairs in day window, % ms', n,
    round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();

  -- Keep the nearest p_max_starts start points that reach at least one site
  -- through the graph within one day (marked routes are sparse: many
  -- parkings sit on isolated urban walking routes).
  delete from _starts s where s.id not in (
    select s2.id from _starts s2 join points p on p.id = s2.id
    where exists (select 1 from _mat m join _sites t on t.vertex_id = m.b where m.a = s2.vertex_id)
    order by p.geom <-> center
    limit p_max_starts);

  -- Partial routes: start, list of site ids/vertices, effort per day.
  drop table if exists _partial;
  create temp table _partial on commit drop as
  select s.id as start_id, s.vertex_id as start_v, s.vertex_id as last_v,
         array[]::text[] as sites, array[]::bigint[] as site_vs,
         array[]::double precision[] as day_cost, 0.0::double precision as quality
  from _starts s;
  raise notice 'starts: %, sites: %, % ms', (select count(*) from _starts), (select count(*) from _sites),
    round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();

  -- 4. Chain days with beam search (width p_beam per start). On the last
  --    night the site must also have a return leg to the start (loop).
  for day in 1..p_nights loop
    drop table if exists _next;
    create temp table _next on commit drop as
    select * from (
      select p.start_id, p.start_v, s.vertex_id as last_v,
             p.sites || s.id as sites, p.site_vs || s.vertex_id as site_vs,
             p.day_cost || m.agg_cost as day_cost,
             p.quality + s.quality as quality,
             row_number() over (
               partition by p.start_id
               order by p.quality + s.quality - abs(m.agg_cost - (minc + maxc) / 2) / maxc desc
             ) as rn
      from _partial p
      join _mat m on m.a = p.last_v
      join _sites s on s.vertex_id = m.b
      where not (s.vertex_id = any (p.site_vs))
        and s.vertex_id <> p.start_v
        and (day < p_nights or exists (select 1 from _mat r where r.a = s.vertex_id and r.b = p.start_v))
    ) x where rn <= p_beam;

    drop table _partial;
    alter table _next drop column rn;
    alter table _next rename to _partial;
    raise notice 'day %: % partial routes, % ms', day,
      (select count(*) from _partial), round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();
  end loop;

  -- Return leg (loop) from the matrix.
  drop table if exists _ret;
  create temp table _ret on commit drop as
  select m.a as from_v, m.b as to_v, m.agg_cost from _mat m;

  drop table if exists _cand;
  create temp table _cand on commit drop as
  select row_number() over () as cid, p.*, p.day_cost || r.agg_cost as all_cost,
         array[p.start_v] || p.site_vs || p.start_v as stops
  from _partial p
  join _ret r on r.from_v = p.last_v and r.to_v = p.start_v;
  raise notice 'return leg: % candidates, % ms', (select count(*) from _cand),
    round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();

  -- 5. Real paths for every leg of every candidate.
  drop table if exists _legs;
  create temp table _legs on commit drop as
  select c.cid, i as leg, c.stops[i] as a, c.stops[i + 1] as b
  from _cand c, generate_series(1, array_length(c.stops, 1) - 1) i;

  drop table if exists _paths;
  create temp table _paths on commit drop as
  select d.start_vid as a, d.end_vid as b, d.edge
  from pgr_dijkstra(
    'select id, source, target, cost, cost as reverse_cost from _e',
    'select distinct a as source, b as target from _legs',
    directed => false) d
  where d.edge > 0;
  get diagnostics n = row_count;
  create index on _paths (a, b);

  drop table if exists _cand_edges;
  create temp table _cand_edges on commit drop as
  select l.cid, l.leg, p.edge
  from _legs l
  join _paths p on (p.a, p.b) = (l.a, l.b);
  raise notice 'paths: % leg pairs, % ms', (select count(*) from (select distinct a, b from _legs) x),
    round(extract(epoch from clock_timestamp() - t) * 1000); t := clock_timestamp();

  -- 6. Metrics, loop edge-reuse limit, placeholder score.
  drop table if exists _metrics;
  create temp table _metrics on commit drop as
  select ce.cid,
         sum(e.length_m) as total_m,
         sum(e.length_m) filter (where e.terrain_class = 'marked_trail') / nullif(sum(e.length_m), 0) as marked_share,
         1 - count(distinct ce.edge)::numeric / count(*) as reuse,
         array_agg(distinct ce.edge) as edge_set
  from _cand_edges ce join _e e on e.id = ce.edge
  group by ce.cid;

  drop table if exists _day_len;
  create temp table _day_len on commit drop as
  select ce.cid, ce.leg, sum(e.length_m) / 1000 as km
  from _cand_edges ce join _e e on e.id = ce.edge group by ce.cid, ce.leg;

  drop table if exists _ranked;
  create temp table _ranked on commit drop as
  select c.cid, c.start_id, c.sites, m.total_m, m.marked_share, m.reuse, m.edge_set,
         round((c.quality / p_nights * 50 + coalesce(m.marked_share, 0) * 50)::numeric, 1) as score
  from _cand c join _metrics m using (cid)
  where m.reuse <= p_max_reuse;

  -- 7. Drop near-duplicates (>70 % shared edges), keep the better one.
  drop table if exists _kept;
  create temp table _kept (cid bigint, edge_set int[]) on commit drop;
  declare r record;
  begin
    for r in select * from _ranked order by score desc, total_m loop
      exit when (select count(*) from _kept) >= p_max_results;
      if not exists (
        select 1 from _kept k
        where (select count(*) from unnest(k.edge_set) x where x = any (r.edge_set))::numeric
              / least(cardinality(k.edge_set), cardinality(r.edge_set)) > p_similarity
      ) then
        insert into _kept values (r.cid, r.edge_set);
      end if;
    end loop;
  end;
  raise notice 'ranked: %, kept: %, % ms; TOTAL % ms', (select count(*) from _ranked), (select count(*) from _kept),
    round(extract(epoch from clock_timestamp() - t) * 1000), round(extract(epoch from clock_timestamp() - t0) * 1000);

  return query
  select row_number() over (order by r.score desc)::int, r.start_id, r.sites,
         round((r.total_m / 1000)::numeric, 1),
         (select array_agg(round(d.km::numeric, 1) order by d.leg) from _day_len d where d.cid = r.cid),
         round(r.marked_share::numeric, 2), round(r.reuse, 2), r.score
  from _ranked r join _kept k using (cid)
  order by r.score desc;
end;
$$;

revoke all on function routing_experiment.search_routes from public, anon, authenticated;
