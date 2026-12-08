-- Gear lists (SPEC.md "Varustelista", phase 1 step 8).
--
-- gear_lists: AI gear lists by inputs_hash (route, weather, group, experience,
-- prompt version, provider, model). The same hash within aiCache.gearListDays
-- returns the stored list. Shared with share_token. Diet and allergy text is
-- never stored: such lists are returned to the browser only.
--
-- gear_items: catalogue of gear kinds for partner links (phase 3). Empty now.

create table public.gear_lists (
  id uuid primary key default gen_random_uuid(),
  -- Generated routes expire and are deleted; a shared list keeps its own snapshot.
  route_id uuid references public.routes (id) on delete set null,
  inputs_hash text not null,
  inputs jsonb not null,
  result jsonb not null,
  share_token text not null unique,
  -- Phase 2 (accounts); null without an account.
  user_id uuid references auth.users (id) on delete cascade,
  provider text not null,
  model text not null,
  created_at timestamptz not null default now()
);

create index gear_lists_inputs_hash_idx on public.gear_lists (inputs_hash, created_at desc);
create index gear_lists_route_idx on public.gear_lists (route_id);

alter table public.gear_lists enable row level security;
revoke all on table public.gear_lists from anon, authenticated;
grant select, insert, update, delete on table public.gear_lists to service_role;
-- No policies: read by share token and written on the server only. Owner
-- policies (user_id = auth.uid()) come with accounts in phase 2.

create table public.gear_items (
  id uuid primary key default gen_random_uuid(),
  -- Matches the item kinds of the gear list output (lib/ai/prompts/gear-list.ts).
  kind text not null unique,
  name text not null,
  category text not null,
  typical_weight_g integer,
  affiliate_url text,
  is_safety boolean not null default false
);

alter table public.gear_items enable row level security;
revoke all on table public.gear_items from anon, authenticated;
grant select on table public.gear_items to anon, authenticated;
grant select, insert, update, delete on table public.gear_items to service_role;

create policy gear_items_public_read on public.gear_items
  for select to anon, authenticated
  using (true);
