-- PostGIS and pgRouting (SPEC.md, "Tekninen pino": Supabase Postgres + PostGIS + pgRouting).
-- Installed into the `extensions` schema as Supabase recommends.

create schema if not exists extensions;

create extension if not exists postgis with schema extensions;
create extension if not exists pgrouting with schema extensions;
