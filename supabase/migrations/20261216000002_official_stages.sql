-- Official route day split and winter routes (V08, V30, 9.12.2026):
--  * V08 every official multi-day result gets a day split. Overnight places are
--    positioned along a measured line that chains all parts of the route by
--    nearest end regardless of gap size (gaps add no distance), and the nights
--    are picked together (dynamic programming): each day inside the difficulty's
--    day distance window, as even as possible. A route whose places do not allow
--    that for the requested number of nights is not offered for it.
--  * V30 official routes whose name marks a winter route (skating, ski track,
--    snowmobile, winter walking; search.winterRouteNamePatterns) are left out of
--    non-winter searches. Done at search time because the weekly import rewrites
--    routes and Lipas route types do not tell winter routes apart.

-- Measured line through all parts of a (multi)line ---------------------------
-- Starts from the longest part and keeps attaching the part whose end is
-- nearest to either end of the chain (reversed when needed). M is the distance
-- in km along the parts walked so far; the straight joins between parts keep M
-- constant. EPSG:3067.
create or replace function public.official_route_measure_line(g geometry)
returns geometry
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $$
declare
  parts geometry[];
  used boolean[];
  n int;
  ordered geometry[];
  chain geometry;
  m float8;
  best_i int;
  best_d float8;
  best_mode int;
  d float8;
  cs geometry;
  ce geometry;
  ps geometry;
  pe geometry;
  piece geometry;
  len float8;
begin
  if g is null then
    return null;
  end if;
  select array_agg(x.pg order by st_length(x.pg) desc) into parts
  from (select st_force2d(st_transform((dp).geom, 3067)) as pg
        from st_dump(st_linemerge(g)) dp
        where st_length((dp).geom) > 0) x;
  n := coalesce(array_length(parts, 1), 0);
  if n = 0 then
    return null;
  end if;
  used := array_fill(false, array[n]);
  used[1] := true;
  ordered := array[parts[1]];
  loop
    best_i := null;
    best_d := null;
    cs := st_startpoint(ordered[1]);
    ce := st_endpoint(ordered[array_length(ordered, 1)]);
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
    exit when best_i is null;
    piece := case when best_mode in (2, 4) then st_reverse(parts[best_i]) else parts[best_i] end;
    ordered := case when best_mode in (1, 2) then array_append(ordered, piece) else array_prepend(piece, ordered) end;
    used[best_i] := true;
  end loop;
  m := 0;
  foreach piece in array ordered loop
    len := st_length(piece) / 1000;
    chain := case when chain is null then st_addmeasure(piece, m, m + len)
                  else st_makeline(chain, st_addmeasure(piece, m, m + len)) end;
    m := m + len;
  end loop;
  return chain;
end;
$$;

revoke all on function public.official_route_measure_line(geometry) from public, anon, authenticated;
grant execute on function public.official_route_measure_line(geometry) to service_role;

-- Day split of an official route -----------------------------------------------
-- p_places: [{pos (km from start), name, cat, point}] sorted by pos. Picks one
-- place per night so that every day is within [p_min_km, p_max_km] and the sum
-- of squared deviations from an even split is smallest. Returns the stages
-- ([{day, km, type, name, point}], last day ends at the route end) or null when
-- no such choice exists.
create or replace function public.official_route_stages(
  p_places jsonb, p_length_km float8, p_days int, p_min_km float8, p_max_km float8, p_category_types jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $$
declare
  pos float8[];
  n int;
  even float8;
  -- cost[(k - 1) * n + i]: best cost of nights 1..k with night k at place i; prev likewise
  cost float8[];
  prev int[];
  k int;
  i int;
  j int;
  c float8;
  dk float8;
  best float8;
  best_i int;
  picks int[];
  result jsonb := '[]'::jsonb;
  last_pos float8 := 0;
begin
  if p_days is null or p_days < 2 then
    return null;
  end if;
  select array_agg((e ->> 'pos')::float8 order by o) into pos
  from jsonb_array_elements(p_places) with ordinality as t(e, o);
  n := coalesce(array_length(pos, 1), 0);
  if n < p_days - 1 then
    return null;
  end if;
  even := p_length_km / p_days;
  cost := array_fill(null::float8, array[(p_days - 1) * n]);
  prev := array_fill(null::int, array[(p_days - 1) * n]);
  for k in 1 .. p_days - 1 loop
    for i in 1 .. n loop
      -- the rest of the route must still fit the remaining days
      continue when p_length_km - pos[i] < (p_days - k) * p_min_km
                 or p_length_km - pos[i] > (p_days - k) * p_max_km;
      if k = 1 then
        dk := pos[i];
        if dk between p_min_km and p_max_km then
          cost[i] := (dk - even) ^ 2;
        end if;
      else
        best := null;
        best_i := null;
        for j in 1 .. i - 1 loop
          continue when cost[(k - 2) * n + j] is null;
          dk := pos[i] - pos[j];
          continue when dk < p_min_km or dk > p_max_km;
          c := cost[(k - 2) * n + j] + (dk - even) ^ 2;
          if best is null or c < best then best := c; best_i := j; end if;
        end loop;
        if best is not null then
          cost[(k - 1) * n + i] := best;
          prev[(k - 1) * n + i] := best_i;
        end if;
      end if;
    end loop;
  end loop;

  -- last night: add the final day
  best := null;
  best_i := null;
  k := p_days - 1;
  for i in 1 .. n loop
    continue when cost[(k - 1) * n + i] is null;
    dk := p_length_km - pos[i];
    continue when dk < p_min_km or dk > p_max_km;
    c := cost[(k - 1) * n + i] + (dk - even) ^ 2;
    if best is null or c < best then best := c; best_i := i; end if;
  end loop;
  if best_i is null then
    return null;
  end if;

  picks := array_fill(null::int, array[p_days - 1]);
  i := best_i;
  for k in reverse p_days - 1 .. 1 loop
    picks[k] := i;
    i := prev[(k - 1) * n + i];
  end loop;

  for k in 1 .. p_days - 1 loop
    result := result || jsonb_build_object(
      'day', k,
      'km', round((pos[picks[k]] - last_pos)::numeric, 1),
      'type', p_category_types ->> (p_places -> (picks[k] - 1) ->> 'cat'),
      'name', p_places -> (picks[k] - 1) ->> 'name',
      'point', p_places -> (picks[k] - 1) -> 'point');
    last_pos := pos[picks[k]];
  end loop;
  return result || jsonb_build_object(
    'day', p_days, 'km', round((p_length_km - last_pos)::numeric, 1),
    'type', null, 'name', null, 'point', null);
end;
$$;

revoke all on function public.official_route_stages(jsonb, float8, int, float8, float8, jsonb) from public, anon, authenticated;
grant execute on function public.official_route_stages(jsonb, float8, int, float8, float8, jsonb) to service_role;

-- Search results ---------------------------------------------------------------
-- p_filters keys set by lib/search/results.ts (acceptedCategories, categoryTypes: see
-- 20261215000002_search_fixes.sql). Changed from that version: official multi-day
-- routes need a day split (official_route_stages) and winter routes are left out.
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
