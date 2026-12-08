-- Partner products for the gear list (decision 9.12.2026: monetisation
-- structure now, partners later).
--
-- gear_items: the standard item types. The AI gives every list row one
-- item_key from this vocabulary (lib/ai/prompts/gear-list.ts gearItemKeys,
-- minus the catch-all "other"). The column is renamed from kind, and
-- affiliate_url moves to partner_products.
--
-- partner_products: a partner's product for one item_key. Shown under
-- matching rows with "Kaupallinen yhteistyö" while active and valid. The AI
-- never sees these: they are fetched only when a list is displayed.
--
-- partner_clicks: click counts per product and day. No personal data
-- (no IP, no user, no list).

alter table public.gear_items rename column kind to item_key;
alter table public.gear_items drop column affiliate_url;

insert into public.gear_items (item_key, name, category, is_safety) values
  ('sleeping_bag', 'Makuupussi', 'sleeping', true),
  ('sleeping_pad', 'Makuualusta', 'sleeping', true),
  ('tent', 'Teltta', 'sleeping', false),
  ('tarp', 'Laavukangas', 'sleeping', false),
  ('sit_pad', 'Istuinalusta', 'sleeping', false),
  ('base_layer', 'Aluskerrasto', 'clothing', false),
  ('mid_layer', 'Välikerros', 'clothing', false),
  ('insulated_jacket', 'Toppatakki', 'clothing', true),
  ('rain_jacket', 'Sadetakki', 'clothing', true),
  ('rain_pants', 'Sadehousut', 'clothing', false),
  ('hiking_pants', 'Retkeilyhousut', 'clothing', false),
  ('warm_hat', 'Pipo', 'clothing', false),
  ('sun_hat', 'Lippis tai hattu', 'clothing', false),
  ('gloves', 'Hanskat', 'clothing', false),
  ('socks', 'Sukat', 'clothing', false),
  ('hiking_boots', 'Vaelluskengät', 'clothing', false),
  ('winter_boots', 'Talvikengät', 'clothing', false),
  ('gaiters', 'Säärystimet', 'clothing', false),
  ('neck_gaiter', 'Kaulaputki', 'clothing', false),
  ('spare_clothes', 'Vaihtovaatteet', 'clothing', false),
  ('headlamp', 'Otsalamppu', 'lighting', true),
  ('spare_batteries', 'Varaparistot', 'lighting', false),
  ('water_bottle', 'Juomapullo', 'water', true),
  ('water_treatment', 'Vedenpuhdistus', 'water', true),
  ('water_container', 'Vesikanisteri', 'water', false),
  ('stove', 'Retkikeitin', 'kitchen', false),
  ('fuel', 'Polttoaine', 'kitchen', false),
  ('cookware', 'Kattila', 'kitchen', false),
  ('utensils', 'Ruokailuvälineet', 'kitchen', false),
  ('thermos', 'Termospullo', 'kitchen', false),
  ('food', 'Ruoka', 'kitchen', false),
  ('first_aid_kit', 'Ensiapupakkaus', 'first_aid', true),
  ('blister_care', 'Rakkolaastarit', 'first_aid', false),
  ('medications', 'Omat lääkkeet', 'first_aid', true),
  ('tick_remover', 'Punkkipihdit', 'first_aid', false),
  ('map', 'Kartta', 'navigation', true),
  ('compass', 'Kompassi', 'navigation', true),
  ('offline_map', 'Offline-kartta', 'navigation', false),
  ('gps', 'GPS-laite', 'navigation', false),
  ('fire_starter', 'Tulentekovälineet', 'heat_fire', true),
  ('knife', 'Puukko', 'heat_fire', false),
  ('saw_or_axe', 'Saha tai kirves', 'heat_fire', false),
  ('emergency_blanket', 'Avaruuslakana', 'heat_fire', true),
  ('hand_warmers', 'Lämpöpussit', 'heat_fire', false),
  ('phone', 'Puhelin', 'emergency', true),
  ('power_bank', 'Varavirtalähde', 'emergency', true),
  ('emergency_app', '112 Suomi -sovellus', 'emergency', true),
  ('whistle', 'Pilli', 'emergency', false),
  ('toilet_paper', 'Vessapaperi', 'hygiene', false),
  ('hand_sanitizer', 'Käsidesi', 'hygiene', false),
  ('trash_bag', 'Roskapussi', 'hygiene', false),
  ('toiletries', 'Hygieniatarvikkeet', 'hygiene', false),
  ('insect_repellent', 'Hyttyskarkote', 'hygiene', false),
  ('mosquito_net', 'Hyttyshattu', 'hygiene', false),
  ('sunscreen', 'Aurinkovoide', 'hygiene', false),
  ('sunglasses', 'Aurinkolasit', 'hygiene', false),
  ('skis', 'Sukset', 'clothing', false),
  ('snowshoes', 'Lumikengät', 'clothing', false),
  ('snow_shovel', 'Lumilapio', 'emergency', false),
  ('ice_picks', 'Jäänastat', 'emergency', true),
  ('traction_spikes', 'Liukuesteet', 'clothing', false),
  ('child_carrier', 'Lastenkantorinkka', 'children', false),
  ('child_snacks', 'Lasten välipalat', 'children', false),
  ('child_comfort_item', 'Lapsen unilelu', 'children', false),
  ('dog_leash', 'Koiran talutin', 'dog', false),
  ('dog_food', 'Koiranruoka', 'dog', false),
  ('dog_bowl', 'Koiran kuppi', 'dog', false),
  ('dog_sleeping_pad', 'Koiran makuualusta', 'dog', false),
  ('dog_jacket', 'Koiran takki', 'dog', false),
  ('dog_booties', 'Koiran tossut', 'dog', false),
  ('dog_poop_bags', 'Kakkapussit', 'dog', false),
  ('dog_pack', 'Koiran reppu', 'dog', false),
  ('backpack', 'Rinkka', 'sleeping', false),
  ('repair_kit', 'Korjaussarja', 'emergency', false)
on conflict (item_key) do nothing;

create table public.partner_products (
  id uuid primary key default gen_random_uuid(),
  item_key text not null references public.gear_items (item_key) on update cascade,
  partner text not null,
  product_name text not null,
  price_eur numeric(10, 2),
  image_url text,
  affiliate_url text not null,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint partner_products_valid_range check (valid_until is null or valid_until > valid_from),
  constraint partner_products_https check (affiliate_url ~ '^https://')
);

create index partner_products_item_key_idx on public.partner_products (item_key) where active;

alter table public.partner_products enable row level security;
revoke all on table public.partner_products from anon, authenticated;
grant select, insert, update, delete on table public.partner_products to service_role;
-- No policies: read and managed on the server only (service_role).

create table public.partner_clicks (
  product_id uuid not null references public.partner_products (id) on delete cascade,
  day date not null,
  clicks integer not null default 0,
  primary key (product_id, day)
);

alter table public.partner_clicks enable row level security;
revoke all on table public.partner_clicks from anon, authenticated;
grant select, insert, update, delete on table public.partner_clicks to service_role;
-- No policies: written by partner_click() and read for reporting on the server only.

-- Counts one click on a product shown now and returns its affiliate URL;
-- null (and no count) when the product is unknown, inactive or out of its
-- validity window. Day in Finnish time.
create function public.partner_click(p_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_url text;
begin
  select affiliate_url into v_url
  from public.partner_products
  where id = p_id
    and active
    and valid_from <= now()
    and (valid_until is null or valid_until > now());
  if v_url is null then
    return null;
  end if;
  insert into public.partner_clicks (product_id, day, clicks)
  values (p_id, (now() at time zone 'Europe/Helsinki')::date, 1)
  on conflict (product_id, day) do update set clicks = public.partner_clicks.clicks + 1;
  return v_url;
end;
$$;

revoke all on function public.partner_click(uuid) from public, anon, authenticated;
grant execute on function public.partner_click(uuid) to service_role;
