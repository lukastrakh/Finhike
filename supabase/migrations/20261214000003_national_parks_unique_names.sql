-- Merge park parts whose name carries a suffix such as "(Rauman kaupunki)"
-- (Selkämeren kansallispuisto was listed twice). Same signature and grants.

create or replace function public.national_parks_with_routes()
returns table (name text, lat double precision, lon double precision, route_count integer)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with parks as (
    select regexp_replace(pa.name, ' \(.*\)$', '') as name, st_union(pa.geom) as geom
    from public.protected_areas pa
    where pa.kind = 'national_park' and pa.name is not null
    group by 1
  )
  select
    p.name,
    st_y(st_pointonsurface(p.geom)) as lat,
    st_x(st_pointonsurface(p.geom)) as lon,
    count(r.id)::integer as route_count
  from parks p
  left join public.routes r on r.kind = 'official' and st_intersects(r.geom, p.geom)
  group by p.name, p.geom
  order by p.name;
$$;
