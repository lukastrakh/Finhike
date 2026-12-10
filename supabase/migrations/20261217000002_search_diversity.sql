-- V31 / V34: more choice and nearer routes in search results.
-- search_route_results (last defined in 20261216000002_official_stages.sql) now
--  * keeps at most routing.maxResultsPerOvernightPair results with the same set of
--    overnight places (order ignored, so a reversed route counts as the same) and at
--    most routing.maxResultsPerOvernightPlace results through any one overnight place,
--    the best-ranked first;
--  * drops a generated route whose line mostly runs on a better-ranked generated
--    route (search.resultSimilarityThreshold of its length within
--    search.resultOverlapBufferM);
--  * lists routes farther than search.farKm from the searched place only when fewer
--    than search.farMinNearResults nearer routes are found, after them and flagged
--    isFar (shown in a separate section).

-- Search results ---------------------------------------------------------------
-- p_filters keys set by lib/search/results.ts (acceptedCategories, categoryTypes: see
-- 20261215000002_search_fixes.sql). Official multi-day routes need a day split
-- (official_route_stages, 20261216000002); diversity and far routes: see above.
create or replace function public.search_route_results(p_filters jsonb, p_generated uuid[], p_cfg jsonb)
returns jsonb
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  with recursive f as (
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
      (p_cfg #>> '{search,farKm}')::float8 as far_km,
      (p_cfg #>> '{search,farMinNearResults}')::int as far_min_near,
      (p_cfg #>> '{search,resultSimilarityThreshold}')::float8 as similar_share,
      (p_cfg #>> '{search,resultOverlapBufferM}')::float8 as overlap_buffer_m,
      (p_cfg #>> '{routing,maxResultsPerOvernightPlace}')::int as max_per_place,
      (p_cfg #>> '{routing,maxResultsPerOvernightPair}')::int as max_per_pair,
      array(select jsonb_array_elements_text(p_cfg #> '{search,winterRouteNamePatterns}')) as winter_patterns,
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
    -- Multi-day routes that can be offered at all: hiking route types (no fitness,
    -- city or multi-use routes); only these get the overnight place lookup.
    cross join lateral (
      select x.eff_days > 1 and exists (
               select 1 from public.official_routes ot
               where ot.id = r.official_route_id and ot.route_type = any (c.multi_day_types)) as multi
    ) md
    -- Measured line through all parts of the route (km along the parts walked).
    cross join lateral (
      select case when md.multi then public.official_route_measure_line(r.geom) end as line
      offset 0 -- computed once per route, not inlined into every place row
    ) ln
    -- Overnight places of an accepted type near the route (by water when asked)
    -- and where along it they are (km from the start, scaled to the route length).
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object(
               'pos', q.pos, 'name', q.name, 'cat', q.category,
               'point', st_asgeojson(q.geom, 5)::jsonb -> 'coordinates') order by q.pos), '[]'::jsonb) as places
      from (
        select p.name, p.category, p.geom,
               st_interpolatepoint(ln.line, st_transform(p.geom, 3067))
                 / nullif(st_m(st_endpoint(ln.line)), 0) * r.length_km as pos
        from public.places p
        where md.multi
          and p.status = 'active'
          and p.category = any (c.accepted_cats)
          and (not c.near_water or p.near_water_m <= c.near_water_m)
          and st_dwithin(p.geom, r.geom, c.services_m / 111320.0 / cos(radians(70.5)))
          and st_dwithin(p.geom::geography, r.geom::geography, c.services_m)
      ) q
      where q.pos is not null
    ) o
    -- Day split: one overnight place per night, every day inside the day distance
    -- window, as even as possible; null when the places do not allow it.
    cross join lateral (
      select case when md.multi and r.length_km / x.eff_days between c.day_min_km and c.day_max_km then
        public.official_route_stages(o.places, r.length_km, x.eff_days, c.day_min_km, c.day_max_km, c.category_types)
      end as stages
      offset 0
    ) st
    where r.kind = 'official'
      and c.season = 'summer'
      and (c.center is null or c.radius is null or (
            r.geom && st_expand(c.center, c.radius / (111320.0 * cos(radians(least(c.lat + 1, 70.5)))))
            and st_dwithin(r.geom::geography, c.center::geography, c.radius)))
      and (c.nights is null or r.length_km / x.eff_days between c.day_min_km and c.day_max_km)
      and (c.difficulty is null or x.eff_difficulty = c.difficulty)
      -- multi-day: a hiking route type with an overnight place for every night (day split)
      and (x.eff_days = 1 or st.stages is not null)
      -- winter routes (skating, ski tracks, snowmobile, winter walking) only in winter searches
      and (c.season = 'winter' or not exists (
            select 1 from unnest(c.winter_patterns) wp where r.name ~* wp))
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
  -- Overnight places of each route (generated: place id or wild camp point; official:
  -- the day split's place), whether it is far, and its rank (best first).
  keyed as (
    select k.*,
           (select string_agg(x, '|' order by x) from unnest(k.night_keys) x) as pair_key,
           row_number() over (order by k.is_far, k.near_rank, k.score_final desc nulls last, k.length_km, k.id) as rk
    from (
      select m.*,
             array(select distinct x from unnest(case when m.kind = 'official' then
                     array(select coalesce(e ->> 'name', e ->> 'point')
                           from jsonb_array_elements(coalesce(m.official_stages, '[]'::jsonb)) e
                           where e ->> 'type' is not null)
                   else
                     array(select coalesce(s.end_place_id::text, st_astext(s.end_point))
                           from public.route_stages s
                           where s.route_id = m.id and s.overnight_type is not null)
                   end) x where x is not null) as night_keys,
             coalesce(m.distance_km > c.far_km, false) as is_far
      from filtered m, c
    ) k
  ),
  -- Generated routes in metres (simplified to the buffer) and their buffers, for the overlap check.
  lines as (
    select k.*, g.geom_m, st_length(g.geom_m) as len_m,
           st_buffer(g.geom_m, c.overlap_buffer_m) as buf_m
    from keyed k
    cross join c
    cross join lateral (
      select case when k.kind = 'generated'
                  then st_simplify(st_transform(k.geom, 3067), c.overlap_buffer_m / 2) end as geom_m
    ) g
  ),
  -- Picks routes best first, skipping one when the picked ones already have
  -- max_per_pair routes with the same overnight places (in any order) or
  -- max_per_place routes through one of its overnight places, or (generated) when
  -- most of its line runs on a picked generated route.
  pick as (
    select 0::bigint as rk, '{}'::uuid[] as kept, '{}'::text[] as places, '{}'::text[] as pairs
    union all
    select l.rk,
           case when d.ok then p.kept || l.id else p.kept end,
           case when d.ok then p.places || l.night_keys else p.places end,
           case when d.ok and l.pair_key is not null then p.pairs || l.pair_key else p.pairs end
    from pick p
    join lines l on l.rk = p.rk + 1
    cross join c
    cross join lateral (
      select (l.pair_key is null or coalesce(cardinality(array_positions(p.pairs, l.pair_key)), 0) < c.max_per_pair)
         and not exists (
               select 1 from unnest(l.night_keys) x
               where coalesce(cardinality(array_positions(p.places, x)), 0) >= c.max_per_place)
         and (l.kind <> 'generated' or not exists (
               select 1 from lines q
               where q.id = any (p.kept) and q.kind = 'generated' and q.geom && l.geom
                 and st_length(st_intersection(l.geom_m, q.buf_m))
                     / nullif(least(l.len_m, q.len_m), 0) > c.similar_share)) as ok
    ) d
    where cardinality(p.kept) < c.lim
  ),
  picked as (
    select l.* from lines l
    where l.id = any ((select p.kept from pick p order by p.rk desc limit 1)::uuid[])
  ),
  -- Far routes only when there are not enough near ones.
  limited as (
    select r.* from picked r, c
    where not r.is_far
       or (select count(*) from picked n where not n.is_far) < c.far_min_near
    order by r.rk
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
    'isFar', r.is_far,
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
  ) order by r.rk), '[]'::jsonb)
  from limited r;
$$;

revoke all on function public.search_route_results(jsonb, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.search_route_results(jsonb, uuid[], jsonb) to service_role;
