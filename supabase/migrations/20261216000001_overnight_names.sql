-- V30 data parts: places that are not overnight places by name, and sign texts as names.
--
--  * Lean-tos, huts, kotas and camp sites whose NAME is a grill/cooking place
--    (Parkin Grilli, grillikatos, keittokatos) become campfire; saunas, weather
--    shelters, swimming spots, cafés, toilets and similar become day_shelter.
--    Only when neither name nor description has an overnight word (laavu, tupa,
--    kämppä, mökki, maja, pirtti, kota, kammi, varaus, vuokra, camping, ...), so
--    "Saunalahden laavu" and rentable saunas stay. Same patterns as
--    nonOvernightNameRules in config/place-types.ts (the import applies them too,
--    Lipas category wins in the merge, so the weekly import keeps the result).
--  * Generated routes that spend a night at a reclassified place are deleted with
--    the searches listing them (route_stages and route_places cascade).
--  * Parking/toilet/water names that are sign texts (taulu, kyltti, opaste) are
--    cleared (config signTextNamePattern).

create temp table _non_overnight on commit drop as
select p.id,
       case when lower(p.name) ~ 'grilli|keittokatos|nuotiopaikka|tulipaikka'
            then 'campfire' else 'day_shelter' end as new_category
from public.places p
where p.status = 'active'
  and p.name is not null
  and p.category in ('lean_to', 'kota', 'wilderness_hut', 'reservable_hut', 'camp_site')
  and not (p.category = 'reservable_hut' and p.source = 'osm' and p.attributes ->> 'reservation' = 'required')
  and lower(p.name) ~ 'grilli|keittokatos|nuotiopaikka|tulipaikka|sauna(?![a-zäö])|sääsuoja|uimaranta|uimapaikka|käymälä|kahvila|kahvio|ravintola|kioski|pukukoppi|varasto|opastus|infotaulu|bussikatos|odotuskatos|pysäkki'
  and lower(coalesce(p.name, '') || ' ' || coalesce(p.description, ''))
      !~ 'laavu|tupa|kämppä|mökki|(^|[^a-zäö])maja([^a-zäö]|$)|pirtti|(^|[^a-zäö])kota([^a-zäö]|$)|kammi|varaus|vuokra|yöpy|majoit|autio|camping|leirintä|telttail|teltta|leiri';

create temp table _stale_routes on commit drop as
select distinct r.id
from public.routes r
join public.route_stages s on s.route_id = r.id
where r.kind = 'generated'
  and s.overnight_type is not null
  and s.end_place_id in (select id from _non_overnight);

delete from public.route_searches where route_ids && array(select id from _stale_routes);
delete from public.routes where id in (select id from _stale_routes);

update public.places p
set category = n.new_category, updated_at = now()
from _non_overnight n
where p.id = n.id;

update public.places
set name = null, updated_at = now()
where category in ('parking', 'toilet', 'water')
  and name ~* 'taulu|kyltti|opaste';
