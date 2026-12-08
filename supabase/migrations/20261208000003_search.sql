-- Search (SPEC.md "Haku ja suodattimet", "Tekoälytoiminnot"; phase 1 step 6):
-- official Lipas routes as searchable routes, AI and geocoding caches, the
-- per-IP rate limit, AI call log and the result query.

-- routes: official routes keep their Lipas geometry (may be a multi-line) ----

alter table public.routes
  alter column geom type extensions.geometry(Geometry, 4326) using geom::extensions.geometry(Geometry, 4326),
  add column official_route_id uuid unique references public.official_routes (id) on delete cascade;

create index routes_kind_idx on public.routes (kind);

-- ai_cache ------------------------------------------------------------------
-- Structured AI results by key = hash(feature, provider, model, input).

create table public.ai_cache (
  key text primary key,
  feature text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index ai_cache_expires_idx on public.ai_cache (expires_at);

alter table public.ai_cache enable row level security;
revoke all on table public.ai_cache from anon, authenticated;
grant select, insert, update, delete on table public.ai_cache to service_role;
-- No policies: server-only.

-- ai_calls ------------------------------------------------------------------
-- One row per AI request (cost tracking in the admin view, phase 2).

create table public.ai_calls (
  id bigint generated always as identity primary key,
  feature text not null,
  provider text not null,
  model text not null,
  input_tokens integer,
  output_tokens integer,
  ok boolean not null,
  duration_ms integer,
  created_at timestamptz not null default now()
);

alter table public.ai_calls enable row level security;
revoke all on table public.ai_calls from anon, authenticated;
grant select, insert, update, delete on table public.ai_calls to service_role;
-- No policies: server-only.

-- rate_limits ---------------------------------------------------------------
-- key = HMAC of the visitor IP (never the IP itself) or a user id.

create table public.rate_limits (
  key text not null,
  action text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, action, window_start)
);

create index rate_limits_window_idx on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;
grant select, insert, update, delete on table public.rate_limits to service_role;
-- No policies: server-only.

-- Counts one use of p_action by p_key in the current day (Europe/Helsinki)
-- and says whether it is within p_limit. Rows older than p_retention_hours
-- are removed on the way (hashed IPs are not kept longer).
create or replace function public.rate_limit_hit(p_key text, p_action text, p_limit integer, p_retention_hours integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  win timestamptz := date_trunc('day', now() at time zone 'Europe/Helsinki') at time zone 'Europe/Helsinki';
  n integer;
begin
  delete from public.rate_limits where window_start < now() - make_interval(hours => p_retention_hours);
  insert into public.rate_limits as r (key, action, window_start, count)
  values (p_key, p_action, win, 1)
  on conflict (key, action, window_start) do update set count = r.count + 1
  returning r.count into n;
  return n <= p_limit;
end;
$$;

-- geocode_cache -------------------------------------------------------------

create table public.geocode_cache (
  query text primary key, -- normalised place text
  result jsonb not null,  -- candidates from the MML geocoder
  created_at timestamptz not null default now()
);

alter table public.geocode_cache enable row level security;
revoke all on table public.geocode_cache from anon, authenticated;
grant select, insert, update, delete on table public.geocode_cache to service_role;
-- No policies: server-only.

-- Score distribution + official routes as searchable routes ------------------
-- Replaces the step 5 version: also upserts every scored official route into
-- routes (kind = official) with days, difficulty and shape derived from its
-- length, ascent and geometry.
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
  loop_end_m float8 := (p_cfg #>> '{routing,officialLoopEndpointM}')::float8;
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
      case when st_numgeometries(st_linemerge(o.geom)) = 1
                and st_dwithin(st_startpoint(st_geometryn(st_linemerge(o.geom), 1))::geography,
                               st_endpoint(st_geometryn(st_linemerge(o.geom), 1))::geography, loop_end_m)
           then 'loop' else 'point_to_point' end,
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
      (p_cfg #>> '{search,resultsLimit}')::int as lim
  ),
  c as (
    select f.*, case when f.lon is not null then st_setsrid(st_makepoint(f.lon, f.lat), 4326) end as center
    from f
  ),
  official as (
    select r.*
    from public.routes r, c
    where r.kind = 'official'
      and c.season = 'summer'
      and (c.center is null or c.radius is null or (
            r.geom && st_expand(c.center, c.radius / (111320.0 * cos(radians(least(c.lat + 1, 70.5)))))
            and st_dwithin(r.geom::geography, c.center::geography, c.radius)))
      and (c.nights is null or (case when c.at_least then r.days >= c.nights + 1 else r.days = c.nights + 1 end))
      and (c.difficulty is null or r.difficulty = c.difficulty)
      -- multi-day official routes: an overnight place of an accepted type along the way
      and (r.days = 1 or c.overnight is null or exists (
            select 1 from public.places p
            where p.status = 'active'
              and p.category = any (
                    case when 'hut' = any (c.overnight) then array['wilderness_hut', 'reservable_hut'] else '{}' end
                 || case when 'lean_to' = any (c.overnight) then array['lean_to', 'kota'] else '{}' end
                 || case when 'camp_site' = any (c.overnight) or 'wild_camp' = any (c.overnight)
                         then array['camp_site'] else '{}' end)
              and st_dwithin(p.geom, r.geom, c.services_m / 111320.0 / cos(radians(70.5)))
              and st_dwithin(p.geom::geography, r.geom::geography, c.services_m)))
  ),
  candidates as (
    select r.* from public.routes r where r.id = any (p_generated)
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
            case when r.days = 1
              then coalesce((r.score_subscores #>> '{raw,near_water_share}')::float8, 0) >= c.day_water_share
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
    'days', r.days,
    'ascentM', r.ascent_m,
    'connectorKm', r.connector_km,
    'difficulty', r.difficulty,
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
        order by rp.km_from_start
        limit 3
      ) h),
    'bbox', jsonb_build_array(st_xmin(r.geom), st_ymin(r.geom), st_xmax(r.geom), st_ymax(r.geom)),
    'geometry', st_asgeojson(st_simplify(r.geom, (select simplify_deg from c)), 5)::jsonb
  ) order by r.score_final desc nulls last, r.length_km), '[]'::jsonb)
  from filtered r;
$$;

revoke all on function public.rate_limit_hit(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.refresh_score_distribution(jsonb) from public, anon, authenticated;
revoke all on function public.search_route_results(jsonb, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, integer, integer) to service_role;
grant execute on function public.refresh_score_distribution(jsonb) to service_role;
grant execute on function public.search_route_results(jsonb, uuid[], jsonb) to service_role;
