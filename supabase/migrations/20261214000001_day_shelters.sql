-- Day shelters (V23, V18, V05 OSM part) and clean place names (V24).
--
--  * New non-overnight place category day_shelter: taukotupa, päivätupa and
--    OSM weather/picnic shelters (shelter_type weather_shelter, picnic_shelter).
--    The route builder lists overnight categories explicitly (lean_to, kota,
--    wilderness_hut, reservable_hut, camp_site), so day_shelter is never a
--    night stop; the map shows it as a dimmed rest place.
--  * Existing rows are reclassified like config/place-types.ts does at import
--    (OSM weather shelters tagged lean_to; day huts; names with taukotupa or
--    päivätupa that are not a kota). Lipas categories win over OSM tags.
--  * Generated routes that end a day at a reclassified place are deleted,
--    with the searches that list them (cached results would still show e.g.
--    "Uimavalvonta" as an overnight place); stages and route_places cascade.
--  * Raw names: " / " becomes ", " and category words are lower-cased when
--    they are not the first word (list = placeNameCategoryWords in
--    config/place-types.ts; the import cleans new names the same way).

alter table public.places drop constraint places_category_check;
alter table public.places add constraint places_category_check check (category in (
  'lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'day_shelter', 'campfire',
  'camp_site', 'viewpoint', 'parking', 'toilet', 'water'
));

-- 1. Reclassify ----------------------------------------------------------------

create temp table _day_shelters on commit drop as
select p.id
from public.places p
where p.status = 'active'
  and (
    -- OSM weather and picnic shelters imported as lean_to
    (p.source = 'osm' and p.category = 'lean_to'
     and p.attributes ->> 'shelter_type' in ('weather_shelter', 'picnic_shelter'))
    -- huts marked day-use by the previous import rules
    or (p.category = 'wilderness_hut' and p.attributes ->> 'day_use' = 'true')
    -- taukotupa / päivätupa by name, unless it is a kota or can be reserved
    or (p.category in ('lean_to', 'wilderness_hut')
        and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) ~ 'päivätupa|taukotupa'
        and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) !~ '\mkota\M|kota$|kodan\M|kammi'
        and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) !~ 'varaus|varattava|vuokra')
  );

-- Routes that spend a night at a reclassified place (and the searches listing them).
create temp table _stale_routes on commit drop as
select distinct r.id
from public.routes r
join public.route_stages s on s.route_id = r.id
where r.kind = 'generated'
  and s.overnight_type is not null
  and s.end_place_id in (select id from _day_shelters);

delete from public.route_searches where route_ids && array(select id from _stale_routes);
delete from public.routes where id in (select id from _stale_routes);

update public.places p
set category = 'day_shelter',
    attributes = case when lower(coalesce(p.name, '') || ' ' || coalesce(p.description, '')) ~ 'päivätupa|taukotupa'
                      then p.attributes || '{"day_use": true}'::jsonb else p.attributes end,
    updated_at = now()
where p.id in (select id from _day_shelters);

-- 2. Clean names ---------------------------------------------------------------

create function pg_temp.clean_place_name(p_name text) returns text
language plpgsql immutable as $$
declare
  out_name text := regexp_replace(btrim(p_name), '\s+/\s+', ', ', 'g');
  w text;
begin
  foreach w in array array[
    'laavu', 'kota', 'taukotupa', 'päivätupa', 'autiotupa', 'varaustupa', 'tupa', 'nuotiopaikka',
    'tulipaikka', 'telttailualue', 'telttapaikka', 'taukopaikka', 'sääsuoja', 'kammi', 'grillikatos',
    'leiripaikka', 'keittokatos', 'grillipaikka'] loop
    out_name := regexp_replace(out_name, '(\S\s)' || initcap(w) || '(?=[\s,.)]|$)', '\1' || w, 'g');
  end loop;
  return nullif(out_name, '');
end;
$$;

update public.places p
set name = pg_temp.clean_place_name(p.name)
where p.name is not null
  and p.name is distinct from pg_temp.clean_place_name(p.name);
