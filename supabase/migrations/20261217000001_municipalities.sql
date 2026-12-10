-- Municipality from location (V32). Boundaries: Statistics Finland WFS
-- (tilastointialueet:kunta1000k, CC BY 4.0), loaded by scripts/import/municipalities.py.
-- Lipas kunta_nimi_fi follows the owner, not the location (Kämmenlampi in Nuuksio
-- showed "Helsinki"), so places and official routes are re-labelled from the polygons.

create table public.municipalities (
  code text primary key,
  name_fi text not null,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  updated_at timestamptz not null default now()
);

create index municipalities_geom_idx on public.municipalities using gist (geom);

comment on table public.municipalities is 'Municipality boundaries (Statistics Finland, CC BY 4.0); loaded by the weekly import.';

alter table public.municipalities enable row level security;
revoke all on table public.municipalities from anon, authenticated;
grant select on table public.municipalities to anon, authenticated;
grant select, insert, update, delete on table public.municipalities to service_role;

create policy municipalities_public_read on public.municipalities
  for select to anon, authenticated using (true);

-- Name of the municipality containing a point; NULL outside all polygons
-- (e.g. a place on the coast beyond the generalised boundary).
create or replace function public.municipality_at(p_geom extensions.geometry)
returns text
language sql
stable
parallel safe
set search_path = ''
as $$
  select m.name_fi
  from public.municipalities m
  where extensions.st_intersects(m.geom, p_geom)
  order by m.code
  limit 1;
$$;

-- Sets places.attributes.municipality and official_routes.attributes.kunta_nimi_fi
-- from location. Rows outside every polygon keep their Lipas value. Returns counts.
create or replace function public.update_municipalities()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  places_changed int;
  routes_changed int;
begin
  if not exists (select 1 from public.municipalities) then
    return jsonb_build_object('places_changed', 0, 'routes_changed', 0, 'skipped', 'no municipalities loaded');
  end if;

  with m as (
    select p.id, public.municipality_at(p.geom) as name
    from public.places p
  ), upd as (
    update public.places p
    set attributes = p.attributes || jsonb_build_object('municipality', m.name)
    from m
    where m.id = p.id and m.name is not null
      and p.attributes ->> 'municipality' is distinct from m.name
    returning 1
  )
  select count(*) into places_changed from upd;

  -- Official routes: municipality of the first point of the route.
  with m as (
    select o.id, public.municipality_at(extensions.st_startpoint(extensions.st_geometryn(o.geom, 1))) as name
    from public.official_routes o
  ), upd as (
    update public.official_routes o
    set attributes = o.attributes || jsonb_build_object('kunta_nimi_fi', m.name)
    from m
    where m.id = o.id and m.name is not null
      and o.attributes ->> 'kunta_nimi_fi' is distinct from m.name
    returning 1
  )
  select count(*) into routes_changed from upd;

  return jsonb_build_object('places_changed', places_changed, 'routes_changed', routes_changed);
end;
$$;

revoke all on function public.municipality_at(extensions.geometry) from public;
revoke all on function public.update_municipalities() from public, anon, authenticated;
grant execute on function public.municipality_at(extensions.geometry) to anon, authenticated, service_role;
grant execute on function public.update_municipalities() to service_role;

-- The /kartta place card and area list: prefer the polygon, then the place's own value,
-- then the nearest place's (same signature as before).
create or replace function public.place_municipality(p_geom extensions.geometry, p_own text, p_within_m real)
returns text
language sql
stable
parallel safe
set search_path = ''
as $$
  select coalesce(
    public.municipality_at(p_geom),
    p_own,
    (
      select q.attributes ->> 'municipality'
      from public.places q
      where q.status = 'active'
        and q.attributes ? 'municipality'
        and extensions.st_dwithin(q.geom, p_geom, p_within_m / 111320.0 / cos(radians(extensions.st_y(p_geom))))
      order by q.geom operator(extensions.<->) p_geom
      limit 1
    )
  );
$$;
