-- app_config: runtime overrides for tunable numbers (SPEC.md, "Tietomalli").
-- Defaults live in config/app-config.ts. One row per top-level section
-- (e.g. key = 'scoring', value = {"bayesK": 6}); the app deep-merges rows
-- over the defaults and validates the result.
--
-- Access: server only. The app reads/writes with the secret key
-- (service_role). Visitors (anon/authenticated) get no access; the admin
-- view (phase 2) goes through server-side code.

create table public.app_config (
  key text primary key
    check (key in (
      'scoring', 'difficulty', 'routing', 'wildCamping', 'driving',
      'rateLimits', 'aiCache', 'community', 'import', 'images'
    )),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now()
);

comment on table public.app_config is
  'Overrides for config/app-config.ts defaults, one row per section.';

alter table public.app_config enable row level security;

revoke all on table public.app_config from anon, authenticated;
grant select, insert, update, delete on table public.app_config to service_role;

-- No RLS policies on purpose: anon/authenticated have neither grants nor
-- policies; service_role bypasses RLS.
