-- Search results: official routes walked at the requested pace (days and
-- difficulty from the duration filter, day distance within the difficulty
-- window, accepted overnight places along the way, by water when asked),
-- and highlights for official routes from places near the line.
-- Replaces public.search_route_results from 20261208000003_search.sql.

-- Search results ------------------------------------------------------------
-- p_filters (normalised by the server, lib/search/):
--   lon, lat         centre or null (whole Finland)
--   radiusKm         null = no distance limit
--   nights           null = any; nightsAtLeast: true for "3+ nights"
--   difficulty       null or easy | moderate | hard
--   overnight        null or subset of hut, lean_to, camp_site, wild_camp
--   shapes           null or subset of loop, partial_out_and_back, out_and_back, point_to_point
--   season           summer | winter
--   minScore         0–100
--   nearWater        overnight places within scoring.nearWaterM of water
--                    (day trips: share near water ≥ search.dayTripNearWaterShare)
--   protectedArea    the route runs at least partly in a protected area
-- p_generated: routes the builder returned for this search (any kind of
-- official route within the area is added here).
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
    where r.kind = 'official'
      and c.season = 'summer'
      and (c.center is null or c.radius is null or (
            r.geom && st_expand(c.center, c.radius / (111320.0 * cos(radians(least(c.lat + 1, 70.5)))))
            and st_dwithin(r.geom::geography, c.center::geography, c.radius)))
      and (c.nights is null or r.length_km / x.eff_days between c.day_min_km and c.day_max_km)
      and (c.difficulty is null or x.eff_difficulty = c.difficulty)
      -- multi-day: an overnight place of an accepted type along the way (by water when asked)
      and (x.eff_days = 1 or exists (
            select 1 from public.places p
            where p.status = 'active'
              and p.category = any (
                    case when c.overnight is null or 'hut' = any (c.overnight)
                         then array['wilderness_hut', 'reservable_hut'] else '{}' end
                 || case when c.overnight is null or 'lean_to' = any (c.overnight)
                         then array['lean_to', 'kota'] else '{}' end
                 || case when c.overnight is null or 'camp_site' = any (c.overnight) or 'wild_camp' = any (c.overnight)
                         then array['camp_site'] else '{}' end)
              and (not c.near_water or p.near_water_m <= c.near_water_m)
              and st_dwithin(p.geom, r.geom, c.services_m / 111320.0 / cos(radians(70.5)))
              and st_dwithin(p.geom::geography, r.geom::geography, c.services_m)))
  ),
  candidates as (
    select r.*, r.days as eff_days, r.difficulty as eff_difficulty from public.routes r where r.id = any (p_generated)
    union all
    select * from official
  ),
  filtered as (
    select r.*,
           case when c.center is not null
                then st_distance(r.geom::geography, c.center::geography) / 1000 end as distance_km
    from candidates r, c
    where coalesce(r.score_final, 0) >= c.min_score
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
    order by r.score_final desc nulls last, r.length_km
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
  ) order by r.score_final desc nulls last, r.length_km), '[]'::jsonb)
  from filtered r;
$$;

revoke all on function public.search_route_results(jsonb, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.search_route_results(jsonb, uuid[], jsonb) to service_role;
