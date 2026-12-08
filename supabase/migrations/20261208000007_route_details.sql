-- Route page (/reitit/[slug], SPEC "Reittisivu"): everything the page needs
-- for one route in one call.
--
-- p_nights: optional duration from the search (official routes can be walked
-- at different paces: days and difficulty are then computed as in
-- search_route_results). p_full_geometry: unsimplified geometry (GPX).
--
-- Elevation profile: the route line is sampled every routePage.profileStepM
-- (at most routePage.profileMaxPoints samples); each sample takes the
-- elevation of the nearest graph edge within scoring.officialRouteEdgeMatchM,
-- interpolated along that edge's elevation_m samples. Samples without a
-- nearby edge are left out.
create or replace function public.route_details(p_slug text, p_nights int, p_full_geometry boolean, p_cfg jsonb)
returns jsonb
language plpgsql
stable
set search_path = public, extensions, pg_temp
as $$
declare
  r public.routes;
  lat float8;
  start_pt geometry;
  end_pt geometry;
  eff_days int;
  eff_difficulty text;
  day_max float8 := (p_cfg #>> '{difficulty,hard,maxKmPerDay}')::float8;
  step_m float8 := (p_cfg #>> '{routePage,profileStepM}')::float8;
  max_points int := (p_cfg #>> '{routePage,profileMaxPoints}')::int;
  match_m float8 := (p_cfg #>> '{scoring,officialRouteEdgeMatchM}')::float8;
  services_m float8 := (p_cfg #>> '{scoring,servicesWithinM}')::float8;
  parking_m float8 := (p_cfg #>> '{routePage,startParkingWithinM}')::float8;
  municipality_m float8 := (p_cfg #>> '{routePage,municipalityWithinKm}')::float8 * 1000;
  simplify_m float8 := (p_cfg #>> '{search,resultGeometrySimplifyM}')::float8;
  result jsonb;
begin
  select * into r from public.routes where slug = p_slug;
  if not found then
    return null;
  end if;

  lat := st_y(st_centroid(r.geom));
  start_pt := st_startpoint(st_geometryn(st_linemerge(r.geom), 1));
  end_pt := st_endpoint(st_geometryn(st_linemerge(r.geom), st_numgeometries(st_linemerge(r.geom))));

  eff_days := r.days;
  eff_difficulty := r.difficulty;
  if r.kind = 'official' and p_nights is not null then
    eff_days := case when p_nights >= (p_cfg #>> '{routing,maxNights}')::int
                     then greatest(p_nights + 1, ceil(r.length_km / day_max)::int)
                     else p_nights + 1 end;
    eff_difficulty := public.stage_difficulty((r.length_km / eff_days)::real,
                                              (coalesce(r.ascent_m, 0) / eff_days)::real, 0, 1, p_cfg);
  end if;

  with parts as (
    select d.path[1] as part, d.geom, st_length(d.geom::geography) as len
    from st_dump(st_linemerge(r.geom)) d
  ),
  cum as (
    select p.*, coalesce(sum(p.len) over (order by p.part rows between unbounded preceding and 1 preceding), 0) as off
    from parts p
  ),
  step as (
    select greatest(step_m, sum(len) / max_points) as s from parts
  ),
  samples as (
    select distinct on (c.off + least(g * st.s, c.len))
           c.off + least(g * st.s, c.len) as dist_m,
           st_lineinterpolatepoint(c.geom, case when c.len > 0 then least(g * st.s / c.len, 1) else 0 end) as pt
    from cum c
    cross join step st
    cross join lateral generate_series(0, ceil(c.len / st.s)::int) g
    order by c.off + least(g * st.s, c.len)
  ),
  ele as (
    select s.dist_m, x.z
    from samples s
    cross join lateral (
      select e.elevation_m as arr,
             st_linelocatepoint(e.geom, s.pt) * (cardinality(e.elevation_m) - 1) as idx,
             st_distance(e.geom::geography, s.pt::geography) as d
      from public.path_edges e
      where e.elevation_m is not null and cardinality(e.elevation_m) > 0
        and st_dwithin(e.geom, s.pt, match_m / (111320.0 * cos(radians(lat + 1))))
      order by e.geom <-> s.pt
      limit 1
    ) n
    cross join lateral (
      select n.arr[floor(n.idx)::int + 1]
             + coalesce(n.arr[floor(n.idx)::int + 2] - n.arr[floor(n.idx)::int + 1], 0) * (n.idx - floor(n.idx)) as z
    ) x
    where n.d <= match_m
  )
  select jsonb_build_object(
    'id', r.id,
    'slug', r.slug,
    'name', r.name,
    'kind', r.kind,
    'trustBadge', r.trust_badge,
    'lengthKm', r.length_km,
    'days', eff_days,
    'storedDays', r.days,
    'ascentM', r.ascent_m,
    'descentM', r.descent_m,
    'connectorKm', coalesce(r.connector_km, 0),
    'difficulty', eff_difficulty,
    'shape', r.route_shape,
    'season', r.season,
    'score', r.score_final,
    'subscores', r.score_subscores,
    'aiDescription', r.ai_description,
    'aiDescriptionHash', r.ai_description_hash,
    'createdAt', r.created_at,
    'expiresAt', r.expires_at,
    'bbox', jsonb_build_array(st_xmin(r.geom), st_ymin(r.geom), st_xmax(r.geom), st_ymax(r.geom)),
    'start', jsonb_build_object('lon', st_x(start_pt), 'lat', st_y(start_pt)),
    'end', jsonb_build_object('lon', st_x(end_pt), 'lat', st_y(end_pt)),
    'geometry', st_asgeojson(
      case when p_full_geometry then r.geom
           else st_simplifypreservetopology(r.geom, simplify_m / (111320.0 * cos(radians(lat))))
      end, 6)::jsonb,
    'official', (
      select jsonb_build_object('lipasId', o.lipas_id, 'routeType', o.route_type, 'description', o.description,
                                'municipality', o.attributes ->> 'kunta_nimi_fi')
      from public.official_routes o where o.id = r.official_route_id),
    'municipality', coalesce(
      (select o.attributes ->> 'kunta_nimi_fi' from public.official_routes o where o.id = r.official_route_id),
      (select p.attributes ->> 'municipality'
       from public.places p
       where p.status = 'active' and p.attributes ? 'municipality'
         and st_dwithin(p.geom, start_pt, municipality_m / (111320.0 * cos(radians(lat + 1))))
       order by p.geom <-> start_pt
       limit 1)),
    'protectedAreas', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'kind', x.kind) order by x.rank, x.len desc)
      from (
        select pa.name, pa.kind,
               array_position(array['national_park', 'strict_reserve', 'nature_reserve'], pa.kind) as rank,
               st_length(st_intersection(r.geom, pa.geom)::geography) as len
        from public.protected_areas pa
        where pa.name is not null and st_intersects(pa.geom, r.geom)
        order by 3, 4 desc
        limit (p_cfg #>> '{routePage,protectedAreasMax}')::int
      ) x), '[]'::jsonb),
    'startParking', (
      select jsonb_build_object('id', p.id, 'name', p.name,
                                'distanceM', round(st_distance(p.geom::geography, start_pt::geography)))
      from public.places p
      where p.status = 'active' and p.category = 'parking'
        and (p.id = r.start_place_id
             or r.start_place_id is null
                and st_dwithin(p.geom, start_pt, parking_m / (111320.0 * cos(radians(lat + 1)))))
      order by p.id = r.start_place_id desc, p.geom <-> start_pt
      limit 1),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day', s.day_no,
               'lengthKm', s.length_km,
               'ascentM', s.ascent_m,
               'descentM', s.descent_m,
               'connectorKm', coalesce(s.connector_km, 0),
               'difficulty', s.difficulty,
               'overnightType', s.overnight_type,
               'from', case when sp.id is null then null
                            else jsonb_build_object('id', sp.id, 'name', sp.name, 'category', sp.category) end,
               'to', case when ep.id is null then null
                          else jsonb_build_object('id', ep.id, 'name', ep.name, 'category', ep.category) end,
               'endPoint', case when s.end_point is null then null
                                else jsonb_build_object('lon', st_x(s.end_point), 'lat', st_y(s.end_point)) end)
             order by s.day_no)
      from public.route_stages s
      left join public.places sp on sp.id = s.start_place_id
      left join public.places ep on ep.id = s.end_place_id
      where s.route_id = r.id), '[]'::jsonb),
    'placesAlong', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category,
                                          'km', round(x.km::numeric, 1)) order by x.km)
      from (
        select p.id, p.name, p.category, rp.km_from_start as km
        from public.route_places rp join public.places p on p.id = rp.place_id
        where rp.route_id = r.id and p.status = 'active'
        union all
        select p.id, p.name, p.category,
               st_linelocatepoint(st_geometryn(st_linemerge(r.geom), 1), p.geom) * r.length_km
        from public.places p
        where r.kind = 'official' and p.status = 'active' and p.category <> 'parking'
          and st_dwithin(p.geom, r.geom, services_m / (111320.0 * cos(radians(lat + 1))))
          and st_dwithin(p.geom::geography, r.geom::geography, services_m)
      ) x), '[]'::jsonb),
    'profile', coalesce((select jsonb_agg(jsonb_build_array(round((e.dist_m / 1000)::numeric, 2), round(e.z::numeric))
                                          order by e.dist_m)
                         from ele e where e.z is not null), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.route_details(text, int, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.route_details(text, int, boolean, jsonb) to service_role;
