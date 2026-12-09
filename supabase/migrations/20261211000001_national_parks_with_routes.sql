-- Home page place list (SPEC "Etusivu", "Retkeile Suomessa"): national
-- parks that have at least one official route, with a point inside the
-- park as the search centre. Read-only over public tables, so security
-- invoker; the result is cached by the app for a day.

create or replace function public.national_parks_with_routes()
returns table (name text, lat double precision, lon double precision, route_count integer)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with parks as (
    select pa.name, st_union(pa.geom) as geom
    from public.protected_areas pa
    where pa.kind = 'national_park' and pa.name is not null
    group by pa.name
  )
  select
    p.name,
    st_y(st_pointonsurface(p.geom)) as lat,
    st_x(st_pointonsurface(p.geom)) as lon,
    count(r.id)::integer as route_count
  from parks p
  join public.routes r on r.kind = 'official' and st_intersects(r.geom, p.geom)
  group by p.name, p.geom
  order by p.name;
$$;

revoke all on function public.national_parks_with_routes() from public;
grant execute on function public.national_parks_with_routes() to anon, authenticated, service_role;
