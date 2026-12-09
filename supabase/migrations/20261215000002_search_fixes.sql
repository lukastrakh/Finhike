-- Search fixes (V04-V08, 9.12.2026):
--  * V04 official route shape tolerates gaps between geometry parts and an open
--    end gap (routing.officialLoopGapM / officialLoopGapShare): "rengasreitti"
--    whose Lipas line stops a few hundred metres short is a loop.
--    After migrating, rewrite stored shapes: npx tsx --env-file=.env.local scripts/routes/reshape-official.ts
--  * V05 overnight places of official multi-day routes must be of the categories
--    the overnight filter accepts (sent by the app from config/place-types.ts)
--  * V06 the two builder runs (near and full radius) store identical generated
--    routes under different ids: results keep one per geometry and stops
--  * V08 official multi-day routes get a day split (stages) like generated ones,
--    using the overnight places found by the per-night check

-- Ordered line through the parts of a (multi)line ----------------------------
-- Starts from the longest part and keeps attaching the part whose end is
-- nearest to either end of the chain (reversing it when needed) while that gap
-- is at most p_gap_m. With p_complete the result is null unless every part was
-- attached; otherwise the chain covers only the parts it reached.
create or replace function public.official_route_chain(g geometry, p_gap_m float8, p_complete boolean)
returns geometry
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $$
declare
  parts geometry[];
  used boolean[];
  n int;
  chain geometry;
  best_i int;
  best_d float8;
  best_mode int;
  d float8;
  cs geometry;
  ce geometry;
  ps geometry;
  pe geometry;
  piece geometry;
begin
  if g is null then
    return null;
  end if;
  select array_agg(x.pg order by st_length(x.pg) desc) into parts
  from (select st_transform((dp).geom, 3067) as pg from st_dump(st_linemerge(g)) dp) x;
  n := coalesce(array_length(parts, 1), 0);
  if n = 0 then
    return null;
  end if;
  used := array_fill(false, array[n]);
  used[1] := true;
  chain := parts[1];
  loop
    best_i := null;
    best_d := null;
    cs := st_startpoint(chain);
    ce := st_endpoint(chain);
    for i in 1 .. n loop
      continue when used[i];
      ps := st_startpoint(parts[i]);
      pe := st_endpoint(parts[i]);
      -- modes: 1 append, 2 append reversed, 3 prepend, 4 prepend reversed
      d := st_distance(ce, ps);
      if best_d is null or d < best_d then best_d := d; best_i := i; best_mode := 1; end if;
      d := st_distance(ce, pe);
      if d < best_d then best_d := d; best_i := i; best_mode := 2; end if;
      d := st_distance(cs, pe);
      if d < best_d then best_d := d; best_i := i; best_mode := 3; end if;
      d := st_distance(cs, ps);
      if d < best_d then best_d := d; best_i := i; best_mode := 4; end if;
    end loop;
    exit when best_i is null or best_d > p_gap_m;
    piece := case when best_mode in (2, 4) then st_reverse(parts[best_i]) else parts[best_i] end;
    chain := case when best_mode in (1, 2) then st_makeline(chain, piece) else st_makeline(piece, chain) end;
    used[best_i] := true;
  end loop;
  if p_complete and false = any (used) then
    return null;
  end if;
  return st_transform(chain, 4326);
end;
$$;

revoke all on function public.official_route_chain(geometry, float8, boolean) from public, anon, authenticated;
grant execute on function public.official_route_chain(geometry, float8, boolean) to service_role;

-- Official route shape ---------------------------------------------------------
--   out_and_back   first half and reversed second half lie within officialOutAndBackMatchM
--   loop           every part end has another part end within officialLoopEndpointM, or
--                  the parts chain end to end (gaps up to officialLoopGapM) and the chain's
--                  ends are within min(officialLoopGapM, length × officialLoopGapShare)
--   point_to_point otherwise
create or replace function public.official_route_shape(g geometry, p_cfg jsonb)
returns text
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $$
declare
  loop_end_m float8 := (p_cfg #>> '{routing,officialLoopEndpointM}')::float8;
  oab_m float8 := (p_cfg #>> '{routing,officialOutAndBackMatchM}')::float8;
  gap_m float8 := (p_cfg #>> '{routing,officialLoopGapM}')::float8;
  gap_share float8 := (p_cfg #>> '{routing,officialLoopGapShare}')::float8;
  line geometry;
  chain geometry;
  free_ends int;
begin
  if g is null then
    return 'point_to_point';
  end if;
  if st_numgeometries(g) = 1 then
    line := st_geometryn(g, 1);
    if st_numpoints(line) >= 4 and st_hausdorffdistance(
         st_transform(st_linesubstring(line, 0, 0.5), 3067),
         st_transform(st_linesubstring(line, 0.5, 1), 3067)) <= oab_m then
      return 'out_and_back';
    end if;
  end if;

  -- Part ends without another part end nearby: none means the route closes on itself.
  with parts as (
    select (d).geom as pg from st_dump(g) d
  ), ends as (
    select row_number() over () as i, e
    from parts, lateral unnest(array[st_startpoint(pg), st_endpoint(pg)]) e
  )
  select count(*) into free_ends
  from ends a
  where not exists (
    select 1 from ends b
    where b.i <> a.i and st_dwithin(a.e::geography, b.e::geography, loop_end_m));
  if free_ends = 0 then
    return 'loop';
  end if;

  -- Lipas lines often stop short of the start or have small gaps between parts.
  chain := public.official_route_chain(g, gap_m, true);
  if chain is not null and st_dwithin(
       st_startpoint(chain)::geography, st_endpoint(chain)::geography,
       greatest(loop_end_m, least(gap_m, st_length(g::geography) * gap_share))) then
    return 'loop';
  end if;
  return 'point_to_point';
end;
$$;

revoke all on function public.official_route_shape(geometry, jsonb) from public, anon, authenticated;
grant execute on function public.official_route_shape(geometry, jsonb) to service_role;

-- Search results ---------------------------------------------------------------
-- New p_filters keys (set by lib/search/results.ts):
--   acceptedCategories  place categories that count as an overnight place for this search
--   categoryTypes       place category -> overnight type shown in the day split
create or replace function public.search_route_results(p_filters jsonb, p_generated uuid[], p_cfg jsonb)
returns jsonb
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  with f as (
    select
      (p_filters ->> 'lon')::float8 as lon,
      (p_filters ->> 'lat')::float8 as lat,
      (p_filters ->> 'radiusKm')::float8 * 1000 as radius,
      (p_filters ->> 'nights')::int as nights,
      coalesce((p_filters ->> 'nightsAtLeast')::boolean, false) as at_least,
      p_filters ->> 'difficulty' as difficulty,
      case when jsonb_typeof(p_filters -> 'overnight') = 'array'
           then array(select jsonb_array_elements_text(p_filters -> 'overnight')) end as overnight,
      array(select jsonb_array_elements_text(p_filters -> 'acceptedCategories')) as accepted_cats,
      coalesce(p_filters -> 'categoryTypes', '{}'::jsonb) as category_types,
      case when jsonb_typeof(p_filters -> 'shapes') = 'array'
           then array(select jsonb_array_elements_text(p_filters -> 'shapes')) end as shapes,
      coalesce(p_filters ->> 'season', 'summer') as season,
      coalesce((p_filters ->> 'minScore')::float8, 0) as min_score,
      coalesce((p_filters ->> 'nearWater')::boolean, false) as near_water,
      coalesce((p_filters ->> 'protectedArea')::boolean, false) as protected_area,
      (p_cfg #>> '{scoring,nearWaterM}')::float8 as near_water_m,
      (p_cfg #>> '{scoring,servicesWithinM}')::float8 as services_m,
      (p_cfg #>> '{search,dayTripNearWaterShare}')::float8 as day_water_share,
      (p_cfg #>> '{search,resultGeometrySimplifyM}')::float8 / 111320.0 as simplify_deg,
      (p_cfg #>> '{search,resultsLimit}')::int as lim,
      (p_cfg #>> '{search,nearFirstKm}')::float8 as near_first_km,
      (p_cfg #>> '{search,officialStageChainGapM}')::float8 as stage_gap_m,
      (p_cfg #>> '{search,officialStageMinCoverage}')::float8 as stage_min_cover,
      array(select jsonb_array_elements_text(p_cfg #> '{search,multiDayRouteTypes}')) as multi_day_types,
      -- Day distance window of the requested difficulty (any difficulty: easy min … hard max).
      (p_cfg #>> array['difficulty', coalesce(p_filters ->> 'difficulty', 'easy'), 'minKmPerDay'])::float8 as day_min_km,
      (p_cfg #>> array['difficulty', coalesce(p_filters ->> 'difficulty', 'hard'), 'maxKmPerDay'])::float8 as day_max_km
  ),
  c as (
    select f.*, case when f.lon is not null then st_setsrid(st_makepoint(f.lon, f.lat), 4326) end as center
    from f
  ),
  -- Official routes can be walked at different paces: with a duration filter
  -- their days are the requested ones (3+: as many as the day limit needs),
  -- the day distance must fit the difficulty window, and the difficulty is
  -- computed for that pace. Without one, the stored default pace is used.
  official as (
    select r.*, x.eff_days, x.eff_difficulty, st.stages as official_stages
    from public.routes r
    cross join c
    cross join lateral (
      select case when c.nights is null then r.days
                  when c.at_least then greatest(c.nights + 1, ceil(r.length_km / c.day_max_km)::int)
                  else c.nights + 1 end as eff_days
    ) d
    cross join lateral (
      select d.eff_days,
             case when c.nights is null then r.difficulty
                  else public.stage_difficulty((r.length_km / d.eff_days)::real,
                                               (coalesce(r.ascent_m, 0) / d.eff_days)::real, 0, 1, p_cfg)
             end as eff_difficulty
    ) x
    -- Line to measure positions along (multi-day only): the route itself, or for
    -- multi-part routes the parts chained end to end when the chain covers enough of it.
    cross join lateral (
      select case when x.eff_days = 1 then null
                  when st_numgeometries(r.geom) = 1 then st_geometryn(r.geom, 1)
                  else (select ch from (select public.official_route_chain(r.geom, c.stage_gap_m, false) as ch) q
                        where st_length(ch::geography) >= c.stage_min_cover * r.length_km * 1000)
             end as line
    ) ln
    -- Overnight places near the route (multi-day only) and where along it they are (km from the start).
    cross join lateral (
      select count(*)::int as n,
             coalesce(array_agg(q.pos order by q.pos) filter (where q.pos is not null), '{}'::float8[]) as pos,
             coalesce(jsonb_agg(jsonb_build_object(
               'pos', q.pos, 'name', q.name, 'cat', q.category,
               'point', st_asgeojson(q.geom, 5)::jsonb -> 'coordinates') order by q.pos)
               filter (where q.pos is not null), '[]'::jsonb) as places
      from (
        select p.name, p.category, p.geom,
               st_linelocatepoint(ln.line, p.geom) * r.length_km as pos
        from public.places p
        where x.eff_days > 1
          and p.status = 'active'
          and p.category = any (c.accepted_cats)
          and (not c.near_water or p.near_water_m <= c.near_water_m)
          and st_dwithin(p.geom, r.geom, c.services_m / 111320.0 / cos(radians(70.5)))
          and st_dwithin(p.geom::geography, r.geom::geography, c.services_m)
      ) q
    ) o
    -- Day split: one overnight place per night, in order along the route, inside
    -- the day distance window when possible, nearest to an even split; empty when
    -- the places do not allow every day to reach the shortest day distance.
    cross join lateral (
      with recursive pick(k, pos, place) as (
        select 0, 0::float8, null::jsonb
        union all
        select pk.k + 1, (nx.e ->> 'pos')::float8, nx.e
        from pick pk
        cross join lateral (
          select e
          from jsonb_array_elements(o.places) e
          where pk.k < x.eff_days - 1
            -- every day at least the shortest day distance; the longest is preferred, not required
            and (e ->> 'pos')::float8 - pk.pos >= c.day_min_km
            and r.length_km - (e ->> 'pos')::float8 >= (x.eff_days - pk.k - 1) * c.day_min_km
          order by
            case when (e ->> 'pos')::float8 - pk.pos between c.day_min_km and c.day_max_km
                  and r.length_km - (e ->> 'pos')::float8
                      between (x.eff_days - pk.k - 1) * c.day_min_km and (x.eff_days - pk.k - 1) * c.day_max_km
                 then 0 else 1 end,
            abs((e ->> 'pos')::float8 - (pk.pos + (r.length_km - pk.pos) / (x.eff_days - pk.k)))
          limit 1
        ) nx
      ),
      nights as (
        select k, pos, place, pos - lag(pos, 1, 0::float8) over (order by k) as km
        from pick where k > 0
      )
      select case when x.eff_days > 1 and (select count(*) from nights) = x.eff_days - 1 then
        (select jsonb_agg(s.j order by s.day) from (
           select n.k as day, jsonb_build_object(
                    'day', n.k,
                    'km', round(n.km::numeric, 1),
                    'type', c.category_types ->> (n.place ->> 'cat'),
                    'name', n.place ->> 'name',
                    'point', n.place -> 'point') as j
           from nights n
           union all
           select x.eff_days, jsonb_build_object(
                    'day', x.eff_days,
                    'km', round((r.length_km - coalesce((select max(pos) from nights), 0))::numeric, 1),
                    'type', null, 'name', null, 'point', null)
         ) s)
      end as stages
    ) st
    where r.kind = 'official'
      and c.season = 'summer'
      and (c.center is null or c.radius is null or (
            r.geom && st_expand(c.center, c.radius / (111320.0 * cos(radians(least(c.lat + 1, 70.5)))))
            and st_dwithin(r.geom::geography, c.center::geography, c.radius)))
      and (c.nights is null or r.length_km / x.eff_days between c.day_min_km and c.day_max_km)
      and (c.difficulty is null or x.eff_difficulty = c.difficulty)
      -- multi-day: only hiking route types (no fitness, city or multi-use routes) ...
      and (x.eff_days = 1 or exists (
            select 1 from public.official_routes ot
            where ot.id = r.official_route_id and ot.route_type = any (c.multi_day_types)))
      -- ... with an overnight place of an accepted type for every night, each where
      -- the day distance window allows it (by water when asked)
      and (x.eff_days = 1 or (
            o.n >= x.eff_days - 1
            and (c.nights is null or ln.line is null or not exists (
                  select 1 from generate_series(1, x.eff_days - 1) k
                  where not exists (
                    select 1 from unnest(o.pos) u
                    where u between greatest(k * c.day_min_km, r.length_km - (x.eff_days - k) * c.day_max_km)
                                and least(k * c.day_max_km, r.length_km - (x.eff_days - k) * c.day_min_km))))))
  ),
  candidates as (
    select r.*, r.days as eff_days, r.difficulty as eff_difficulty, null::jsonb as official_stages
    from public.routes r where r.id = any (p_generated)
    union all
    select * from official
  ),
  matching as (
    select r.*,
           case when c.center is not null
                then st_distance(r.geom::geography, c.center::geography) / 1000 end as distance_km,
           -- 0 = near the searched place, listed first
           case when c.center is not null
                 and st_distance(r.geom::geography, c.center::geography) / 1000 > c.near_first_km
                then 1 else 0 end as near_rank,
           -- identical generated routes from separate builder runs share this key
           case when r.kind = 'generated' then md5(st_asbinary(r.geom) || coalesce((
                  select string_agg(coalesce(s.end_place_id::text, st_astext(s.end_point)), ',' order by s.day_no)
                  from public.route_stages s where s.route_id = r.id), ''))
                else r.id::text end as dedupe_key
    from candidates r, c
    where coalesce(r.score_final, 0) >= c.min_score
      -- generated routes: every overnight place must be of an accepted category (the builder
      -- types a kota as lean_to)
      and (c.overnight is null or r.kind <> 'generated' or not exists (
            select 1 from public.route_stages s join public.places p on p.id = s.end_place_id
            where s.route_id = r.id and s.overnight_type is not null and p.category <> all (c.accepted_cats)))
      and (c.shapes is null or r.route_shape = any (c.shapes))
      and (not c.protected_area or coalesce((r.score_subscores #>> '{raw,protected_share}')::float8, 0) > 0)
      and (not c.near_water or (
            case when r.eff_days = 1
              then coalesce((r.score_subscores #>> '{raw,near_water_share}')::float8, 0) >= c.day_water_share
              when r.kind = 'official' then true -- checked above (overnight places by water)
              else not exists (
                select 1 from public.route_stages s
                left join public.places p on p.id = s.end_place_id
                where s.route_id = r.id and s.overnight_type is not null
                  and coalesce(
                        p.near_water_m,
                        (select w.near_water_m from public.wild_camp_spots w
                         where w.geom && st_expand(s.end_point, 0.0001)
                         order by w.geom <-> s.end_point limit 1),
                        c.near_water_m + 1) > c.near_water_m)
            end))
  ),
  filtered as (
    select distinct on (m.dedupe_key) m.*
    from matching m
    order by m.dedupe_key, m.score_final desc nulls last, m.id
  ),
  limited as (
    select * from filtered r
    order by near_rank, r.score_final desc nulls last, r.length_km, r.id
    limit (select lim from c)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'slug', r.slug,
    'name', r.name,
    'kind', r.kind,
    'trustBadge', r.trust_badge,
    'lengthKm', r.length_km,
    'days', r.eff_days,
    'ascentM', r.ascent_m,
    'connectorKm', r.connector_km,
    'difficulty', r.eff_difficulty,
    'shape', r.route_shape,
    'score', r.score_final,
    'subscores', jsonb_build_object(
      'scenery', r.score_subscores -> 'scenery',
      'tranquility', r.score_subscores -> 'tranquility',
      'services', r.score_subscores -> 'services'),
    'distanceKm', round(r.distance_km::numeric, 1),
    'overnights', (
      select coalesce(jsonb_agg(jsonb_build_object('type', s.overnight_type, 'name', p.name) order by s.day_no), '[]')
      from public.route_stages s left join public.places p on p.id = s.end_place_id
      where s.route_id = r.id and s.overnight_type is not null),
    -- Day split: each day's distance and where it ends (overnight place or the end).
    'stages', case when r.kind = 'official' then coalesce(r.official_stages, '[]'::jsonb) else (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', s.day_no,
               'km', round(s.length_km::numeric, 1),
               'type', s.overnight_type,
               'name', p.name,
               'point', case when s.overnight_type is not null
                             then st_asgeojson(s.end_point, 5)::jsonb -> 'coordinates' end
             ) order by s.day_no), '[]')
      from public.route_stages s left join public.places p on p.id = s.end_place_id
      where s.route_id = r.id) end,
    'highlights', (
      select coalesce(jsonb_agg(h.name order by h.km), '[]')
      from (
        select p.name, rp.km_from_start as km
        from public.route_places rp join public.places p on p.id = rp.place_id
        where rp.route_id = r.id and p.name is not null
          and (p.category = any ((select accepted_cats from c)::text[]) or p.category = 'viewpoint')
        union all
        -- official routes have no route_places: places near the line
        select p.name, st_linelocatepoint(st_geometryn(r.geom, 1), p.geom) * r.length_km
        from public.places p
        where r.kind = 'official' and p.status = 'active' and p.name is not null
          and (p.category = any ((select accepted_cats from c)::text[]) or p.category = 'viewpoint')
          and st_dwithin(p.geom, r.geom, (select services_m from c) / 111320.0 / cos(radians(70.5)))
          and st_dwithin(p.geom::geography, r.geom::geography, (select services_m from c))
        order by km
        limit 3
      ) h),
    'bbox', jsonb_build_array(st_xmin(r.geom), st_ymin(r.geom), st_xmax(r.geom), st_ymax(r.geom)),
    'geometry', st_asgeojson(st_simplify(r.geom, (select simplify_deg from c)), 5)::jsonb
  ) order by r.near_rank, r.score_final desc nulls last, r.length_km, r.id), '[]'::jsonb)
  from limited r;
$$;

revoke all on function public.search_route_results(jsonb, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.search_route_results(jsonb, uuid[], jsonb) to service_role;
