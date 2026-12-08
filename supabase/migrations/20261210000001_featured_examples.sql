-- Featured examples: a frozen snapshot of a real route and the share token of
-- a real gear list made for it, shown on the home page ("Miten se toimii",
-- "Automaattinen varustelista"). Generated routes expire and are deleted, so
-- the route is copied here; the gear list keeps its own snapshot in
-- gear_lists. Written by scripts/home/pick-example.ts.

create table public.featured_examples (
  key text primary key,
  -- { slug, name, days, nights, lengthKm, ascentM, difficulty, shape, score,
  --   startDate, overnights: [{ id, name, type, day, km }], line: [[lon, lat]…], bbox }
  route jsonb not null,
  gear_list_token text not null references public.gear_lists (share_token) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.featured_examples enable row level security;
revoke all on table public.featured_examples from anon, authenticated;
grant select on table public.featured_examples to anon, authenticated;
grant select, insert, update, delete on table public.featured_examples to service_role;

create policy "Featured examples are public"
  on public.featured_examples for select
  to anon, authenticated
  using (true);
