-- Search quality fixes (V01-V05, 9.12.2026):
--  * results list routes near the searched place first (search.nearFirstKm)
--  * official multi-day routes need an overnight place for every night, placed
--    where the day distance window allows, and a hiking route type
--    (search.multiDayRouteTypes); the "laavu" filter matches lean_to only and
--    generated routes with other overnight categories are dropped
--  * official route shape: loops over multi-part geometries, out_and_back
--  * places named "kota" / "taukotupa" under Lipas 301/302 get the right type
--    (the weekly import applies the same rules from config/place-types.ts)

-- Official route shape ---------------------------------------------------------
-- Handles multi-part (merged) geometries and retraced routes:
--   out_and_back   first half and reversed second half lie within officialOutAndBackMatchM
--   loop           every part end has another part end within officialLoopEndpointM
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
  line geometry;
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
  return case when free_ends = 0 then 'loop' else 'point_to_point' end;
end;
$$;

revoke all on function public.official_route_shape(geometry, jsonb) from public, anon, authenticated;
grant execute on function public.official_route_shape(geometry, jsonb) to service_role;

-- Recomputes the shape of stored official routes (also done by every import run).
create or replace function public.reshape_official_routes(p_cfg jsonb)
returns int
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  n int;
begin
  update public.routes r
  set route_shape = public.official_route_shape(r.geom, p_cfg)
  where r.kind = 'official' and r.route_shape is distinct from public.official_route_shape(r.geom, p_cfg);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.reshape_official_routes(jsonb) from public, anon, authenticated;
grant execute on function public.reshape_official_routes(jsonb) to service_role;

create or replace function public.refresh_score_distribution(p_cfg jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions, pg_temp
as $$
declare
  match_m float8 := (p_cfg #>> '{scoring,officialRouteEdgeMatchM}')::float8;
  min_m float8 := (p_cfg #>> '{scoring,distributionMinRouteKm}')::float8 * 1000;
  min_share float8 := (p_cfg #>> '{scoring,officialRouteMinMatchShare}')::float8;
  day_trip_max float8 := (p_cfg #>> '{difficulty,hard,maxKmPerDay}')::float8;
  multi_day_km float8 := (p_cfg #>> '{difficulty,moderate,maxKmPerDay}')::float8;
  n_routes int;
  n_official int;
  n_removed int;
  m text;
begin
  drop table if exists _ore;
  create temp table _ore on commit drop as
  select r.lipas_id::bigint as rid, e.id as edge
  from public.official_routes r
  join public.path_edges e
    on e.geom && st_expand(r.geom, match_m / 111320.0 / cos(radians(70.5))) -- degrees ≥ match_m anywhere in Finland
   and st_dwithin(st_lineinterpolatepoint(e.geom, 0.5)::geography, r.geom::geography, match_m)
  where r.status = 'active' and r.length_m >= min_m;

  drop table if exists _om;
  create temp table _om on commit drop as
  select m.route_id, m.raw, r.id as official_id
  from public.route_raw_metrics(
    (select array_agg(rid) from _ore), (select array_agg(edge) from _ore), p_cfg) m
  join public.official_routes r on r.lipas_id = m.route_id
  -- Routes mostly missing from the graph would skew the distribution.
  where (m.raw ->> 'length_m')::float8 >= r.length_m * min_share;
  get diagnostics n_routes = row_count;

  if n_routes > 0 then
    foreach m in array array['near_water_share', 'viewpoints_per_10km', 'protected_share', 'off_road_share',
                             'settlement_m', 'crossings_per_10km', 'sites_per_10km', 'water_per_10km',
                             'toilets_per_10km', 'campfires_per_10km'] loop
      insert into public.route_score_distribution as d (metric, breakpoints, sample_size, updated_at)
      select m,
             (percentile_cont((select array_agg(g / 100.0) from generate_series(0, 100) g))
                within group (order by (raw ->> m)::float8))::real[],
             count(*), now()
      from _om
      where raw ->> m is not null
      on conflict (metric) do update
        set breakpoints = excluded.breakpoints, sample_size = excluded.sample_size, updated_at = now();
    end loop;

    -- Official routes: a day trip up to the hard day limit, otherwise as many
    -- days as needed at the moderate day limit. Ascent from the matched edges
    -- (direction unknown: mean of up and down).
    insert into public.routes as rt (slug, name, kind, trust_badge, geom, length_km, days, ascent_m, descent_m,
                                     connector_km, difficulty, route_shape, season, score_computed, score_subscores,
                                     score_final, official_route_id)
    select
      trim(both '-' from regexp_replace(translate(lower(coalesce(o.name, 'reitti')), 'åäöé', 'aaoe'),
                                        '[^a-z0-9]+', '-', 'g')) || '-' || o.lipas_id,
      o.name, 'official', 'official',
      st_linemerge(o.geom),
      round((o.length_m / 1000)::numeric, 1),
      x.days,
      round(a.climb::numeric), round(a.climb::numeric), 0,
      public.stage_difficulty((o.length_m / 1000 / x.days)::real, (a.climb / x.days)::real, 0, 1, p_cfg),
      public.official_route_shape(st_linemerge(o.geom), p_cfg),
      'summer',
      (s.scores ->> 'computed')::real, s.scores, (s.scores ->> 'computed')::real,
      o.id
    from _om om
    join public.official_routes o on o.id = om.official_id
    cross join lateral (
      select case when o.length_m / 1000 <= day_trip_max then 1
                  else ceil(o.length_m / 1000 / multi_day_km)::int end as days
    ) x
    cross join lateral (
      select coalesce(sum((coalesce(e.ascent_m, 0) + coalesce(e.descent_m, 0)) / 2), 0) as climb
      from _ore re join public.path_edges e on e.id = re.edge
      where re.rid = om.route_id
    ) a
    cross join lateral (select public.route_scores(om.raw, p_cfg) as scores) s
    on conflict (official_route_id) do update
      set name = excluded.name, geom = excluded.geom, length_km = excluded.length_km, days = excluded.days,
          ascent_m = excluded.ascent_m, descent_m = excluded.descent_m, difficulty = excluded.difficulty,
          route_shape = excluded.route_shape, score_computed = excluded.score_computed,
          score_subscores = excluded.score_subscores,
          -- keeps the Bayesian blend of later reviews (phase 2) out of this refresh
          score_final = case when rt.review_count = 0 then excluded.score_final else rt.score_final end;
    get diagnostics n_official = row_count;

    delete from public.routes
    where kind = 'official' and official_route_id not in (select official_id from _om);
  end if;

  delete from public.route_searches where expires_at < now();
  delete from public.routes where kind = 'generated' and expires_at < now();
  get diagnostics n_removed = row_count;
  delete from public.ai_cache where expires_at < now();

  return jsonb_build_object('official_routes_scored', n_routes, 'official_routes_upserted', n_official,
                            'expired_routes_removed', n_removed);
end;
$$;


-- Places: kota and taukotupa ---------------------------------------------------
update public.places p
set category = 'kota', updated_at = now()
where p.status = 'active'
  and p.category in ('lean_to', 'wilderness_hut')
  and exists (select 1 from unnest(p.source_refs) r where r like 'lipas:%')
  and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) ~ '\ykota\y|kota$|kodan\y|kammi';

update public.places p
set category = 'wilderness_hut',
    attributes = p.attributes || '{"day_use": true}'::jsonb,
    updated_at = now()
where p.status = 'active'
  and p.category = 'lean_to'
  and exists (select 1 from unnest(p.source_refs) r where r like 'lipas:%')
  and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) ~ 'päivätupa|taukotupa';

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
      array(select jsonb_array_elements_text(p_cfg #> '{search,multiDayRouteTypes}')) as multi_day_types,
      -- Day distance window of the requested difficulty (any difficulty: easy min … hard max).
      (p_cfg #>> array['difficulty', coalesce(p_filters ->> 'difficulty', 'easy'), 'minKmPerDay'])::float8 as day_min_km,
      (p_cfg #>> array['difficulty', coalesce(p_filters ->> 'difficulty', 'hard'), 'maxKmPerDay'])::float8 as day_max_km
  ),
  c as (
    select f.*, case when f.lon is not null then st_setsrid(st_makepoint(f.lon, f.lat), 4326) end as center,
           -- Place categories of the accepted overnight types: a kota is not a lean_to for the "laavu" filter.
           (case when f.overnight is null or 'hut' = any (f.overnight)
                 then array['wilderness_hut', 'reservable_hut'] else '{}'::text[] end
            || case when f.overnight is null or 'lean_to' = any (f.overnight)
                    then array['lean_to'] else '{}'::text[] end
            || case when f.overnight is null then array['kota'] else '{}'::text[] end
            || case when f.overnight is null or 'camp_site' = any (f.overnight) or 'wild_camp' = any (f.overnight)
                    then array['camp_site'] else '{}'::text[] end) as accepted_cats
    from f
  ),
  -- Official routes can be walked at different paces: with a duration filter
  -- their days are the requested ones (3+: as many as the day limit needs),
  -- the day distance must fit the difficulty window, and the difficulty is
  -- computed for that pace. Without one, the stored default pace is used.
  official as (
    select r.*, x.eff_days, x.eff_difficulty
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
    -- Overnight places near the route (multi-day only) and where along it they are (km from the start).
    cross join lateral (
      select count(*)::int as n, coalesce(array_agg(q.pos order by q.pos), '{}'::float8[]) as pos
      from (
        select st_linelocatepoint(st_geometryn(r.geom, 1), p.geom) * r.length_km as pos
        from public.places p
        where x.eff_days > 1
          and p.status = 'active'
          and p.category = any (c.accepted_cats)
          and (not c.near_water or p.near_water_m <= c.near_water_m)
          and st_dwithin(p.geom, r.geom, c.services_m / 111320.0 / cos(radians(70.5)))
          and st_dwithin(p.geom::geography, r.geom::geography, c.services_m)
      ) q
    ) o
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
            and (c.nights is null or st_numgeometries(r.geom) > 1 or not exists (
                  select 1 from generate_series(1, x.eff_days - 1) k
                  where not exists (
                    select 1 from unnest(o.pos) u
                    where u between greatest(k * c.day_min_km, r.length_km - (x.eff_days - k) * c.day_max_km)
                                and least(k * c.day_max_km, r.length_km - (x.eff_days - k) * c.day_min_km))))))
  ),
  candidates as (
    select r.*, r.days as eff_days, r.difficulty as eff_difficulty from public.routes r where r.id = any (p_generated)
    union all
    select * from official
  ),
  filtered as (
    select r.*,
           case when c.center is not null
                then st_distance(r.geom::geography, c.center::geography) / 1000 end as distance_km,
           -- 0 = near the searched place, listed first
           case when c.center is not null
                 and st_distance(r.geom::geography, c.center::geography) / 1000 > c.near_first_km
                then 1 else 0 end as near_rank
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
    order by near_rank, r.score_final desc nulls last, r.length_km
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
    -- Day split of built routes: each day's distance and where it ends (overnight place or the end).
    'stages', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'day', s.day_no,
               'km', round(s.length_km::numeric, 1),
               'type', s.overnight_type,
               'name', p.name,
               'point', case when s.overnight_type is not null
                             then st_asgeojson(s.end_point, 5)::jsonb -> 'coordinates' end
             ) order by s.day_no), '[]')
      from public.route_stages s left join public.places p on p.id = s.end_place_id
      where s.route_id = r.id),
    'highlights', (
      select coalesce(jsonb_agg(h.name order by h.km), '[]')
      from (
        select p.name, rp.km_from_start as km
        from public.route_places rp join public.places p on p.id = rp.place_id
        where rp.route_id = r.id and p.name is not null
          and p.category in ('lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'camp_site', 'viewpoint')
        union all
        -- official routes have no route_places: places near the line
        select p.name, st_linelocatepoint(st_geometryn(r.geom, 1), p.geom) * r.length_km
        from public.places p
        where r.kind = 'official' and p.status = 'active' and p.name is not null
          and p.category in ('lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'camp_site', 'viewpoint')
          and st_dwithin(p.geom, r.geom, (select services_m from c) / 111320.0 / cos(radians(70.5)))
          and st_dwithin(p.geom::geography, r.geom::geography, (select services_m from c))
        order by km
        limit 3
      ) h),
    'bbox', jsonb_build_array(st_xmin(r.geom), st_ymin(r.geom), st_xmax(r.geom), st_ymax(r.geom)),
    'geometry', st_asgeojson(st_simplify(r.geom, (select simplify_deg from c)), 5)::jsonb
  ) order by r.near_rank, r.score_final desc nulls last, r.length_km), '[]'::jsonb)
  from filtered r;
$$;

revoke all on function public.search_route_results(jsonb, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.search_route_results(jsonb, uuid[], jsonb) to service_role;
