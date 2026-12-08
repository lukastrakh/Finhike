-- Route builder: difficulty "any" builds routes once over the widest day
-- window (easy.minKmPerDay … hard.maxKmPerDay) and classifies each route's
-- difficulty afterwards (hardest stage), instead of one run per difficulty.
-- routing.maxResults then applies per difficulty. Otherwise identical to
-- 20261208000004_route_builder_near_water.sql.

-- The route builder. p_params (validated by the server, lib/routes/search.ts):
--   lon, lat         search centre
--   radiusKm         search radius (≤ routing.maxSearchRadiusKm)
--   nights           0..routing.maxNights
--   difficulty       easy | moderate | hard (day distance window, filter), or any
--                    (easy min … hard max, each route classified afterwards)
--   overnightTypes   subset of hut, lean_to, camp_site, wild_camp
--   shape            any | loop | out_and_back | point_to_point
--   season           summer | winter (distance limits × winterDistanceMultiplier)
--   nearWater        optional: overnight places only within scoring.nearWaterM of water
-- Stores up to routing.maxResults routes (kind = generated) and the search in
-- route_searches under p_params_hash; returns {route_ids, timed_out, stats}.
--
-- Outline (SPEC "Kulku"):
--  1. Subgraph within the radius; overnight candidates (places joined to the
--     graph + wild-camp spots); start points = nearest parkings that reach an
--     overnight place within a day.
--  2. Leg matrix: effort distance between start/site pairs within a day
--     (one pgRouting call). Effort = length × routing.edgeWeights.
--  3. Candidates:
--     - nights ≥ 1: beam search (routing.beamWidth per start) chaining days in
--       the day window, closed back to the start (loop) or to another parking
--       (point_to_point); out_and_back mirrors an outward chain from its last
--       overnight place (with an even number of nights, two return days are
--       merged when they fit in one day).
--     - nights = 0: start → place → start (out_and_back), start → two places →
--       start (loop), start → other parking (point_to_point).
--  4. Real paths (pgRouting); the closing leg of a loop is re-routed with
--     the edges already walked costing routing.loopReusePenalty times more.
--     Stage length/ascent (direction-aware),
--     connector km, edge reuse → shape: loop if reuse ≤ loopMaxEdgeReuse,
--     out_and_back if ≥ outAndBackMinReuse, else partial_out_and_back.
--  5. Difficulty per stage (hardest criterion); route = hardest stage; only
--     the requested difficulty is kept (any: all). Score from raw metrics + distribution.
--  6. Near-duplicates (> routing.similarityThreshold shared length) dropped,
--     the best routing.maxResults stored (any: per difficulty).
-- Time limit routing.searchTimeoutMs: the phases check it and stop early with
-- what they have (timed_out = true).
create or replace function public.search_routes(p_params jsonb, p_params_hash text, p_cfg jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions, pg_temp
as $$
declare
  t0 timestamptz := clock_timestamp();
  t timestamptz := clock_timestamp();
  timings jsonb := '{}'::jsonb;
  counts jsonb := '{}'::jsonb;
  deadline timestamptz;
  timed_out boolean := false;

  p_lon float8 := (p_params ->> 'lon')::float8;
  p_lat float8 := (p_params ->> 'lat')::float8;
  nights int := (p_params ->> 'nights')::int;
  diff text := p_params ->> 'difficulty';
  shape text := coalesce(p_params ->> 'shape', 'any');
  season text := coalesce(p_params ->> 'season', 'summer');
  types text[] := array(select jsonb_array_elements_text(coalesce(p_params -> 'overnightTypes', '[]'::jsonb)));
  near_water boolean := coalesce((p_params ->> 'nearWater')::boolean, false);
  water_limit_m float8 := (p_cfg #>> '{scoring,nearWaterM}')::float8;

  mult float8;
  minc float8;
  maxc float8;
  mid float8;
  radius float8;
  beam int := (p_cfg #>> '{routing,beamWidth}')::int;
  max_starts int := (p_cfg #>> '{routing,maxStartPoints}')::int;
  start_cands int := (p_cfg #>> '{routing,startCandidates}')::int;
  max_results int := (p_cfg #>> '{routing,maxResults}')::int;
  similarity float8 := (p_cfg #>> '{routing,similarityThreshold}')::float8;
  loop_max_reuse float8 := (p_cfg #>> '{routing,loopMaxEdgeReuse}')::float8;
  oab_min_reuse float8 := (p_cfg #>> '{routing,outAndBackMinReuse}')::float8;
  p2p_gap float8 := (p_cfg #>> '{routing,pointToPointMinGapKm}')::float8 * 1000;
  min_leg float8 := (p_cfg #>> '{routing,dayLoopMinLegKm}')::float8 * 1000;
  loop_penalty float8 := (p_cfg #>> '{routing,loopReusePenalty}')::float8;
  cache_days int := (p_cfg #>> '{routing,generatedRouteCacheDays}')::int;
  allow_loop boolean := shape in ('any', 'loop');
  allow_oab boolean := shape in ('any', 'out_and_back');
  allow_p2p boolean := shape in ('any', 'point_to_point');

  center geometry;
  env geometry;
  deg float8;
  k int;
  d int;
  n int;
  r record;
  rid uuid;
  ids uuid[] := array[]::uuid[];
begin
  if nights is null or nights < 0 or nights > (p_cfg #>> '{routing,maxNights}')::int then
    raise exception 'nights out of range';
  end if;
  if diff is null or diff not in ('easy', 'moderate', 'hard', 'any') then
    raise exception 'unknown difficulty';
  end if;
  if shape not in ('any', 'loop', 'out_and_back', 'point_to_point') or season not in ('summer', 'winter') then
    raise exception 'unknown shape or season';
  end if;

  -- Candidate phases stop at the deadline minus the time kept for scoring and storing.
  deadline := t0 + make_interval(secs => ((p_cfg #>> '{routing,searchTimeoutMs}')::float8
                                          - (p_cfg #>> '{routing,searchFinishReserveMs}')::float8) / 1000);
  mult := case when season = 'winter' then (p_cfg #>> '{difficulty,winterDistanceMultiplier}')::float8 else 1 end;
  minc := (p_cfg #>> array['difficulty', case when diff = 'any' then 'easy' else diff end, 'minKmPerDay'])::float8
          * 1000 * mult;
  maxc := (p_cfg #>> array['difficulty', case when diff = 'any' then 'hard' else diff end, 'maxKmPerDay'])::float8
          * 1000 * mult;
  mid := (minc + maxc) / 2;
  radius := least((p_params ->> 'radiusKm')::float8, (p_cfg #>> '{routing,maxSearchRadiusKm}')::float8) * 1000;
  center := st_setsrid(st_makepoint(p_lon, p_lat), 4326);
  env := st_makeenvelope(p_lon - radius / (111320.0 * cos(radians(p_lat))), p_lat - radius / 111320.0,
                         p_lon + radius / (111320.0 * cos(radians(p_lat))), p_lat + radius / 111320.0, 4326);
  -- Degrees that cover maxc metres in any direction (a superset; exact check in metres follows).
  deg := maxc / (111320.0 * cos(radians(p_lat + 1)));

  -- 1. Subgraph, overnight candidates, start points ---------------------------
  drop table if exists _e, _ev, _sites, _pool, _starts, _nodes, _mat, _partial, _next, _cand, _legs, _paths,
                       _ce, _stage, _cm, _ok, _raw, _ranked, _kept;

  create temp table _e on commit drop as
  select e.id, e.source_vertex as source, e.target_vertex as target, e.length_m, e.ascent_m, e.descent_m,
         e.terrain_class, e.geom,
         e.length_m * (p_cfg #>> array['routing', 'edgeWeights', e.terrain_class])::float8 as cost
  from public.path_edges e
  where e.geom && env;
  create index on _e (id);

  create temp table _ev on commit drop as
  select source as v from _e union select target from _e;
  create unique index on _ev (v);

  create temp table _sites on commit drop as
  select distinct on (x.v) x.v, x.place_id, x.otype, x.geom,
         (p_cfg #>> array['routing', 'overnightPreference', x.otype])::float8 as pref
  from (
    select p.vertex_id as v, p.id as place_id, p.geom,
           case when p.category in ('wilderness_hut', 'reservable_hut') then 'hut'
                when p.category in ('lean_to', 'kota') then 'lean_to'
                else 'camp_site' end as otype,
           p.near_water_m
    from public.places p
    where p.status = 'active' and p.vertex_id is not null and p.geom && env
      and p.category in ('lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'camp_site')
    union all
    select w.vertex_id, null, w.geom, 'wild_camp', w.near_water_m
    from public.wild_camp_spots w
    where w.geom && env
  ) x
  where x.v in (select v from _ev)
    -- "Near water" searches: only overnight places by water (day-trip destinations are not filtered).
    and (not near_water or nights = 0 or coalesce(x.near_water_m, water_limit_m + 1) <= water_limit_m)
    -- Day trips use shelters and huts as destinations whatever the overnight filter.
    and ((nights = 0 and x.otype <> 'wild_camp') or (nights > 0 and x.otype = any (types)))
  order by x.v, (p_cfg #>> array['routing', 'overnightPreference', x.otype])::float8 desc;
  create unique index on _sites (v);

  -- Parkings with a start vertex, nearest first, that have an overnight
  -- candidate within one day as the crow flies. Also the end points of
  -- point-to-point routes.
  -- (offset 0 keeps the site check above the sort, so it stops after start_cands hits)
  create temp table _pool on commit drop as
  select x.v, x.place_id, x.geom, x.dist from (
    select * from (
      select distinct on (p.vertex_id) p.vertex_id as v, p.id as place_id, p.geom,
             st_distance(p.geom::geography, center::geography) as dist
      from public.places p
      where p.status = 'active' and p.category = 'parking' and p.vertex_id is not null and p.geom && env
        and p.vertex_id in (select v from _ev)
        and st_dwithin(p.geom::geography, center::geography, radius)
      order by p.vertex_id, p.vertex_distance_m
    ) y
    order by y.dist
    offset 0
  ) x
  where exists (
    select 1 from _sites s
    where st_dwithin(s.geom, x.geom, deg) and st_dwithin(s.geom::geography, x.geom::geography, maxc))
  limit start_cands;
  create unique index on _pool (v);

  create temp table _nodes on commit drop as
  select v, geom from _pool
  union
  select v, geom from _sites where v not in (select v from _pool);

  timings := timings || jsonb_build_object('setup_ms', round(extract(epoch from clock_timestamp() - t) * 1000));
  t := clock_timestamp();

  -- 2. Leg matrix -------------------------------------------------------------
  create temp table _mat on commit drop as
  with c as (
    select c.start_vid as a, c.end_vid as b, c.agg_cost
    from pgr_dijkstraCost(
      'select id, source, target, cost, cost as reverse_cost from _e',
      format('select a.v as source, b.v as target from _nodes a join _nodes b on a.v < b.v
                and st_dwithin(a.geom, b.geom, %s) and st_dwithin(a.geom::geography, b.geom::geography, %s)',
             deg, maxc),
      directed => false) c
    where c.agg_cost <= maxc
  )
  select a, b, agg_cost from c
  union all
  select b, a, agg_cost from c;
  get diagnostics n = row_count;
  create index on _mat (a);
  counts := counts || jsonb_build_object('edges', (select count(*) from _e), 'sites', (select count(*) from _sites),
                                         'parkings', (select count(*) from _pool), 'matrix_pairs', n / 2);

  -- Keep the nearest start points that reach an overnight place in one day.
  create temp table _starts on commit drop as
  select p.v, p.place_id, p.geom
  from _pool p
  where exists (
    select 1 from _mat m join _sites s on s.v = m.b
    where m.a = p.v and m.agg_cost >= case when nights = 0 then min_leg else minc end)
  order by p.dist
  limit max_starts;
  counts := counts || jsonb_build_object('starts', (select count(*) from _starts));

  timings := timings || jsonb_build_object('matrix_ms', round(extract(epoch from clock_timestamp() - t) * 1000));
  t := clock_timestamp();

  -- 3. Candidates -------------------------------------------------------------
  -- stops: vertices in walking order (start … end); nights: whether the
  -- intermediate stops are overnight places (false for day-trip waypoints).
  create temp table _cand (
    cid serial primary key,
    start_v bigint not null,
    end_v bigint not null,
    stops bigint[] not null,
    overnight boolean not null,
    pref float8 not null,
    -- Back at the start through other places: the closing leg is re-routed
    -- away from the edges already walked (routing.loopReusePenalty).
    closing_loop boolean not null default false
  ) on commit drop;

  if clock_timestamp() > deadline then
    timed_out := true;
  elsif nights = 0 then
    if allow_oab then
      insert into _cand (start_v, end_v, stops, overnight, pref)
      select start_v, start_v, array[start_v, b, start_v], false, pref
      from (
        select s.v as start_v, m.b, x.pref,
               row_number() over (partition by s.v order by x.pref - abs(2 * m.agg_cost - mid) / maxc desc) as rn
        from _starts s
        join _mat m on m.a = s.v and 2 * m.agg_cost between minc and maxc
        join _sites x on x.v = m.b
      ) y where rn <= beam;
    end if;
    if allow_loop then
      insert into _cand (start_v, end_v, stops, overnight, pref, closing_loop)
      select start_v, start_v, array[start_v, w1, w2, start_v], false, pref, true
      from (
        select s.v as start_v, m1.b as w1, m2.b as w2, x1.pref + x2.pref as pref,
               row_number() over (
                 partition by s.v
                 order by (x1.pref + x2.pref) / 2 - abs(m1.agg_cost + m2.agg_cost + m3.agg_cost - mid) / maxc desc
               ) as rn
        from _starts s
        join _mat m1 on m1.a = s.v and m1.agg_cost >= min_leg
        join _sites x1 on x1.v = m1.b
        join _mat m2 on m2.a = m1.b and m2.agg_cost >= min_leg and m2.b <> s.v
        join _sites x2 on x2.v = m2.b
        join _mat m3 on m3.a = m2.b and m3.b = s.v
        where m1.agg_cost + m2.agg_cost + m3.agg_cost between minc and maxc
      ) y where rn <= beam;
    end if;
    if allow_p2p then
      insert into _cand (start_v, end_v, stops, overnight, pref)
      select start_v, end_v, array[start_v, end_v], false, 0
      from (
        select s.v as start_v, m.b as end_v,
               row_number() over (partition by s.v order by abs(m.agg_cost - mid)) as rn
        from _starts s
        join _mat m on m.a = s.v and m.agg_cost between minc and maxc
        join _pool e on e.v = m.b and e.v <> s.v
        where not st_dwithin(e.geom::geography, s.geom::geography, p2p_gap)
      ) y where rn <= beam;
    end if;
  else
    -- Beam search over overnight places; on the last night the place must be
    -- closable (back to the start, or to another parking).
    if allow_loop or allow_p2p or allow_oab then
      create temp table _partial on commit drop as
      select s.v as start_v, s.geom as start_geom, s.v as last_v, array[s.v] as stops, 0::float8 as pref
      from _starts s;

      for d in 1..nights loop
        exit when clock_timestamp() > deadline;
        create temp table _next on commit drop as
        select start_v, start_geom, last_v, stops, pref from (
          select p.start_v, p.start_geom, m.b as last_v, p.stops || m.b as stops, p.pref + x.pref as pref,
                 row_number() over (
                   partition by p.start_v
                   order by (p.pref + x.pref) / d - abs(m.agg_cost - mid) / maxc desc, m.b
                 ) as rn
          from _partial p
          join _mat m on m.a = p.last_v and m.agg_cost >= minc
          join _sites x on x.v = m.b
          where m.b <> p.start_v and not (m.b = any (p.stops))
            and (d < nights
                 or (allow_loop or allow_oab) and exists (
                      -- any return within a day: the re-routed loop leg is longer than the shortest
                      select 1 from _mat c where c.a = m.b and c.b = p.start_v)
                 or allow_p2p and exists (
                      select 1 from _mat c join _pool e on e.v = c.b
                      where c.a = m.b and c.agg_cost >= minc and e.v <> p.start_v
                        and not st_dwithin(e.geom::geography, p.start_geom::geography, p2p_gap)))
        ) y where rn <= beam;
        drop table _partial;
        alter table _next rename to _partial;
      end loop;

      if clock_timestamp() > deadline then
        timed_out := true;
      else
        -- Loops (classified by edge reuse later; "out_and_back" requests keep
        -- the ones that turn out to retrace their way).
        if allow_loop or allow_oab then
          insert into _cand (start_v, end_v, stops, overnight, pref, closing_loop)
          select p.start_v, p.start_v, p.stops || p.start_v, true, p.pref, true
          from _partial p
          where exists (select 1 from _mat c where c.a = p.last_v and c.b = p.start_v);
        end if;
        if allow_p2p then
          insert into _cand (start_v, end_v, stops, overnight, pref)
          select distinct on (p.start_v, p.stops) p.start_v, c.b, p.stops || c.b, true, p.pref
          from _partial p
          join _mat c on c.a = p.last_v and c.agg_cost >= minc
          join _pool e on e.v = c.b and e.v <> p.start_v
          where not st_dwithin(e.geom::geography, p.start_geom::geography, p2p_gap)
          order by p.start_v, p.stops, abs(c.agg_cost - mid);
        end if;
      end if;
    end if;

    -- Out-and-back: outward chain of k days, then back through the same
    -- places. With an even number of nights one pair of return days is
    -- merged (the shortest pair, if it fits in one day).
    if allow_oab and not timed_out then
      k := ceil((nights + 1) / 2.0)::int;
      drop table if exists _partial;
      create temp table _partial on commit drop as
      select s.v as start_v, s.v as last_v, array[s.v] as stops, array[]::float8[] as costs, 0::float8 as pref
      from _starts s;
      for d in 1..k loop
        exit when clock_timestamp() > deadline;
        create temp table _next on commit drop as
        select start_v, last_v, stops, costs, pref from (
          select p.start_v, m.b as last_v, p.stops || m.b as stops, p.costs || m.agg_cost as costs,
                 p.pref + x.pref as pref,
                 row_number() over (
                   partition by p.start_v
                   order by (p.pref + x.pref) / d - abs(m.agg_cost - mid) / maxc desc, m.b
                 ) as rn
          from _partial p
          join _mat m on m.a = p.last_v and m.agg_cost >= minc
          join _sites x on x.v = m.b
          where m.b <> p.start_v and not (m.b = any (p.stops))
        ) y where rn <= beam;
        drop table _partial;
        alter table _next rename to _partial;
      end loop;

      if clock_timestamp() > deadline then
        timed_out := true;
      elsif 2 * k = nights + 1 then
        insert into _cand (start_v, end_v, stops, overnight, pref)
        select p.start_v, p.start_v,
               p.stops || array(select p.stops[i] from generate_series(k, 1, -1) i), true, p.pref
        from _partial p
        where cardinality(p.stops) = k + 1;
      else
        -- Return legs, from the turnaround: costs[k], …, costs[1]; merging
        -- return legs j and j+1 skips stop k+1-j on the way back.
        insert into _cand (start_v, end_v, stops, overnight, pref)
        select y.start_v, y.start_v,
               y.stops || array(select y.stops[i] from generate_series(k, 1, -1) i where i <> y.skip), true, y.pref
        from (
          select distinct on (p.start_v, p.stops) p.start_v, p.stops, p.pref, k + 1 - j as skip,
                 p.costs[k + 1 - j] + p.costs[k - j] as merged
          from _partial p, generate_series(1, k - 1) j
          where cardinality(p.stops) = k + 1
          order by p.start_v, p.stops, p.costs[k + 1 - j] + p.costs[k - j]
        ) y
        where y.merged <= maxc;
      end if;
    end if;
  end if;

  get diagnostics n = row_count;
  counts := counts || jsonb_build_object('candidates', (select count(*) from _cand));
  timings := timings || jsonb_build_object('candidates_ms', round(extract(epoch from clock_timestamp() - t) * 1000));
  t := clock_timestamp();

  -- 4. Real paths and stage metrics -------------------------------------------
  create temp table _legs on commit drop as
  select c.cid, i as leg, c.stops[i] as a, c.stops[i + 1] as b,
         case when c.overnight then i else 1 end as day_no
  from _cand c, generate_series(1, cardinality(c.stops) - 1) i;

  create temp table _paths on commit drop as
  select d.start_vid as a, d.end_vid as b, d.path_seq, d.node, d.edge
  from pgr_dijkstra(
    'select id, source, target, cost, cost as reverse_cost from _e',
    'select distinct a as source, b as target from _legs',
    directed => false) d
  where d.edge > 0;
  create index on _paths (a, b);

  create temp table _ce on commit drop as
  select l.cid, l.leg, l.day_no, p.path_seq, p.edge, (p.node = e.source) as fwd,
         e.length_m, e.terrain_class, e.cost,
         case when p.node = e.source then e.ascent_m else e.descent_m end as up,
         case when p.node = e.source then e.descent_m else e.ascent_m end as down
  from _legs l
  join _paths p on p.a = l.a and p.b = l.b
  join _e e on e.id = p.edge;
  create index on _ce (cid);

  -- Loops: re-route the closing leg away from the edges walked so far, so
  -- the way back is another trail where the network allows it.
  for r in
    select c.cid, cardinality(c.stops) - 1 as last_leg, c.stops[cardinality(c.stops) - 1] as a, c.start_v as b,
           (select l.day_no from _legs l where l.cid = c.cid and l.leg = cardinality(c.stops) - 1) as day_no
    from _cand c
    where c.closing_loop
      -- only where the shortest way back retraces too much
      and (select coalesce(sum(u.len * u.times) filter (where u.times > 1), 0) / nullif(sum(u.len * u.times), 0)
           from (select max(length_m) as len, count(*) as times from _ce where cid = c.cid group by edge) u)
          > loop_max_reuse
    order by c.pref desc, c.cid
  loop
    if clock_timestamp() > deadline then
      timed_out := true;
      exit;
    end if;
    delete from _ce where cid = r.cid and leg = r.last_leg;
    insert into _ce (cid, leg, day_no, path_seq, edge, fwd, length_m, terrain_class, cost, up, down)
    select r.cid, r.last_leg, r.day_no, d.path_seq, d.edge, (d.node = e.source), e.length_m, e.terrain_class, e.cost,
           case when d.node = e.source then e.ascent_m else e.descent_m end,
           case when d.node = e.source then e.descent_m else e.ascent_m end
    from pgr_dijkstra(
      format('select id, source, target, cost * case when id = any (%L::bigint[]) then %s else 1 end as cost,
                     cost * case when id = any (%L::bigint[]) then %s else 1 end as reverse_cost from _e',
             (select array_agg(distinct edge) from _ce where cid = r.cid), loop_penalty,
             (select array_agg(distinct edge) from _ce where cid = r.cid), loop_penalty),
      r.a, r.b, directed => false) d
    join _e e on e.id = d.edge;
  end loop;

  timings := timings || jsonb_build_object('paths_ms', round(extract(epoch from clock_timestamp() - t) * 1000));
  t := clock_timestamp();

  create temp table _stage on commit drop as
  select cid, day_no,
         sum(length_m) / 1000 as km,
         sum(coalesce(up, 0)) as ascent,
         sum(coalesce(down, 0)) as descent,
         coalesce(sum(length_m) filter (where terrain_class = 'connector'), 0) / 1000 as connector_km,
         sum(cost) as effort
  from _ce
  group by cid, day_no;

  create temp table _cm on commit drop as
  with use as (
    select cid, edge, max(length_m) as len, count(*) as times from _ce group by cid, edge
  )
  select u.cid,
         sum(u.len * u.times) / 1000 as km,
         sum(u.len * u.times) filter (where u.times > 1) as reused_m,
         coalesce(sum(u.len * u.times) filter (where u.times > 1), 0) / nullif(sum(u.len * u.times), 0) as reuse
  from use u
  group by u.cid;

  -- Shape, difficulty and the requested filters.
  create temp table _ok on commit drop as
  select c.cid, c.start_v, c.end_v, c.stops, c.overnight, c.pref, m.km, m.reuse,
         case when c.end_v <> c.start_v then 'point_to_point'
              when m.reuse <= loop_max_reuse then 'loop'
              when m.reuse >= oab_min_reuse then 'out_and_back'
              else 'partial_out_and_back' end as route_shape,
         (select (array['easy', 'moderate', 'hard'])[max(array_position(array['easy', 'moderate', 'hard'],
                   public.stage_difficulty(s.km::real, s.ascent::real, (s.connector_km / nullif(s.km, 0))::real,
                                           mult::real, p_cfg)))]
          from _stage s where s.cid = c.cid) as difficulty
  from _cand c join _cm m using (cid)
  -- The day window applies to effort (length × edge weight), as when the
  -- legs were chosen: every day of a multi-day route, the whole day trip.
  where (c.overnight and not exists (
           select 1 from _stage s where s.cid = c.cid and s.effort not between minc and maxc))
     or (not c.overnight and (select sum(s.effort) from _stage s where s.cid = c.cid) between minc and maxc);

  counts := counts || jsonb_build_object(
    'before_filters', (select coalesce(jsonb_object_agg(x.label, x.cnt), '{}'::jsonb)
                       from (select route_shape || '/' || difficulty as label, count(*) as cnt from _ok group by 1) x));
  delete from _ok where diff <> 'any' and difficulty <> diff;
  -- A point-to-point route that mostly retraces itself is an out-and-back
  -- ending at another parking: the loop/out-and-back candidates cover it.
  delete from _ok where route_shape = 'point_to_point' and reuse > loop_max_reuse;
  delete from _ok where not (
    shape = 'any'
    or shape = 'loop' and route_shape in ('loop', 'partial_out_and_back')
    or shape = 'out_and_back' and route_shape in ('out_and_back', 'partial_out_and_back')
    or shape = 'point_to_point' and route_shape = 'point_to_point');
  counts := counts || jsonb_build_object('after_filters', (select count(*) from _ok));

  -- 5. Scores -------------------------------------------------------------------
  create temp table _raw on commit drop as
  select m.route_id as cid, m.raw
  from public.route_raw_metrics(
    (select array_agg(ce.cid::bigint) from (select distinct cid, edge from _ce where cid in (select cid from _ok)) ce),
    (select array_agg(ce.edge::int) from (select distinct cid, edge from _ce where cid in (select cid from _ok)) ce),
    p_cfg) m;

  create temp table _ranked on commit drop as
  select o.*, s.scores, (s.scores ->> 'computed')::float8 as score,
         array(select distinct ce.edge from _ce ce where ce.cid = o.cid) as edge_set
  from _ok o
  join _raw w on w.cid = o.cid
  cross join lateral (select public.route_scores(w.raw, p_cfg) as scores) s;

  timings := timings || jsonb_build_object('scores_ms', round(extract(epoch from clock_timestamp() - t) * 1000));
  t := clock_timestamp();

  -- 6. Near-duplicates, then store the best ------------------------------------
  create temp table _kept (cid int, edge_set int[], len float8, difficulty text) on commit drop;
  -- Ties: the requested shape first, then real loops.
  for r in
    select * from _ranked
    order by score desc, case when route_shape = shape then 0 when route_shape = 'loop' then 1 else 2 end, km
  loop
    exit when diff <> 'any' and (select count(*) from _kept) >= max_results;
    continue when (select count(*) from _kept kp where kp.difficulty = r.difficulty) >= max_results;
    if not exists (
      select 1 from _kept kp
      where (select coalesce(sum(e.length_m), 0) from _e e
             where e.id = any (kp.edge_set) and e.id = any (r.edge_set))
            / least(kp.len, (select sum(e.length_m) from _e e where e.id = any (r.edge_set))) > similarity
    ) then
      insert into _kept
      select r.cid, r.edge_set, (select sum(e.length_m) from _e e where e.id = any (r.edge_set)), r.difficulty;
    end if;
  end loop;

  delete from public.routes where params_hash = p_params_hash and kind = 'generated';

  for r in
    select rk.* from _ranked rk join _kept kp using (cid)
    order by rk.score desc, case when rk.route_shape = shape then 0 when rk.route_shape = 'loop' then 1 else 2 end, rk.km
  loop
    insert into public.routes (slug, kind, trust_badge, geom, length_km, days, ascent_m, descent_m, connector_km,
                               difficulty, route_shape, season, edge_reuse, score_computed, score_subscores,
                               score_final, params_hash, start_place_id, end_place_id, expires_at)
    select 'r-' || left(replace(gen_random_uuid()::text, '-', ''), 12), 'generated', 'generated',
           (select st_makeline(array_agg(case when ce.fwd then e.geom else st_reverse(e.geom) end
                                         order by ce.leg, ce.path_seq))
            from _ce ce join _e e on e.id = ce.edge where ce.cid = r.cid),
           round(r.km::numeric, 1),
           nights + 1,
           (select round(sum(ascent)::numeric) from _stage where cid = r.cid),
           (select round(sum(descent)::numeric) from _stage where cid = r.cid),
           (select round(sum(connector_km)::numeric, 2) from _stage where cid = r.cid),
           r.difficulty, r.route_shape, season, round(r.reuse::numeric, 3),
           r.score, r.scores, r.score, p_params_hash,
           (select place_id from _pool where v = r.start_v),
           (select place_id from _pool where v = r.end_v),
           now() + make_interval(days => cache_days)
    returning id into rid;

    insert into public.route_stages (route_id, day_no, geom, length_km, ascent_m, descent_m, connector_km,
                                     difficulty, start_place_id, end_place_id, end_point, overnight_type)
    select rid, s.day_no,
           (select st_makeline(array_agg(case when ce.fwd then e.geom else st_reverse(e.geom) end
                                         order by ce.leg, ce.path_seq))
            from _ce ce join _e e on e.id = ce.edge where ce.cid = r.cid and ce.day_no = s.day_no),
           round(s.km::numeric, 2), round(s.ascent::numeric), round(s.descent::numeric),
           round(s.connector_km::numeric, 2),
           public.stage_difficulty(s.km::real, s.ascent::real, (s.connector_km / nullif(s.km, 0))::real,
                                   mult::real, p_cfg),
           coalesce((select place_id from _sites where v = sv.v_from), (select place_id from _pool where v = sv.v_from)),
           coalesce((select place_id from _sites where v = sv.v_to), (select place_id from _pool where v = sv.v_to)),
           (select pv.geom from public.path_vertices pv where pv.id = sv.v_to),
           case when s.day_no <= nights then (select otype from _sites where v = sv.v_to) end
    from _stage s
    cross join lateral (
      select case when r.overnight then r.stops[s.day_no] else r.stops[1] end as v_from,
             case when r.overnight then r.stops[s.day_no + 1] else r.stops[cardinality(r.stops)] end as v_to
    ) sv
    where s.cid = r.cid;

    -- Places along the route (scoring distances) with their position.
    insert into public.route_places (route_id, place_id, km_from_start)
    select rid, p.id,
           round((st_linelocatepoint(rt.geom, p.geom) * rt.length_km)::numeric, 2)
    from public.routes rt
    join public.places p
      on p.status = 'active'
     and p.category <> 'parking'
     and st_dwithin(p.geom, rt.geom, (p_cfg #>> '{scoring,servicesWithinM}')::float8 / (111320.0 * cos(radians(p_lat + 1))))
     and st_dwithin(p.geom::geography, rt.geom::geography, (p_cfg #>> '{scoring,servicesWithinM}')::float8)
    where rt.id = rid;

    ids := ids || rid;
  end loop;

  timings := timings || jsonb_build_object('store_ms', round(extract(epoch from clock_timestamp() - t) * 1000),
                                           'total_ms', round(extract(epoch from clock_timestamp() - t0) * 1000));
  insert into public.route_searches (params_hash, params, route_ids, timed_out, stats, expires_at)
  values (p_params_hash, p_params, ids, timed_out, jsonb_build_object('counts', counts, 'timings', timings),
          now() + make_interval(days => cache_days))
  on conflict (params_hash) do update
    set params = excluded.params, route_ids = excluded.route_ids, timed_out = excluded.timed_out,
        stats = excluded.stats, created_at = now(), expires_at = excluded.expires_at;

  return jsonb_build_object('route_ids', to_jsonb(ids), 'timed_out', timed_out,
                            'stats', jsonb_build_object('counts', counts, 'timings', timings));
end;
$$;

revoke all on function public.search_routes(jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.search_routes(jsonb, text, jsonb) to service_role;
