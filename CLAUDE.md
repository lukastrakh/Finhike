# CLAUDE.md

@AGENTS.md

**[SPEC.md](SPEC.md) is the source of truth for this project.** Read it before any work. Build in the order of its "Vaiheistus ja hyväksymiskriteerit" section and don't start a phase before the previous one's acceptance criteria pass. If SPEC.md conflicts with reality (an API changed, a free-tier limit is exceeded, a model is retired), stop and ask. Never work around it silently.

Finhike.fi is a Finland-wide hiking service: shelters and huts on a map, automatically built and scored multi-day routes, and an AI-generated gear list.

## Stack

- Next.js 16 (App Router, Cache Components on) + TypeScript + Tailwind CSS 4. This Next.js version differs from older ones: read `node_modules/next/dist/docs/` before writing Next.js code (e.g. Middleware is now `proxy.ts`).
- next-intl: Finnish only for now (`messages/fi.json`), no locale routing. English comes in phase 3.
- Supabase: Postgres + PostGIS + pgRouting, Auth (phase 2), Storage. Everything lives in this one project; no own servers.
- Routing graph: marked hiking/outdoor routes only (Lipas routes + OSM route=hiking/foot) plus ≤500 m connector paths to overnight sites (see SPEC "Reitityskokeen tulokset").
- MapLibre GL JS with the MML background map (phase 1, step 4).
- AI behind a provider-neutral layer (`lib/ai/`). `AI_PROVIDER=openai` (default) or `anthropic`. Model names live in `config/ai.ts`.
- Hosting: Vercel Hobby. Scheduled jobs: GitHub Actions (not Vercel cron).

## Commands

```bash
npm run dev          # dev server
npm run build        # production build
npm run lint         # ESLint
npm run typecheck    # next typegen + tsc
npm run db:migrate   # apply supabase/migrations/*.sql (DATABASE_URL from .env.local); add -- --dry to list pending
# weekly import (also runs in GitHub Actions, .github/workflows/import.yml); needs osmium-tool and .venv with scripts/import/requirements.txt
npx tsx --env-file=.env.local scripts/import/print-config.ts > data/import/config.json
set -a; . ./.env.local; set +a; .venv/bin/python -I scripts/import/run.py --pbf data/osm/finland-latest.osm.pbf [--dry-run]
```

## Layout

- `app/`: routes (Finnish URL paths per SPEC: `/kartta`, `/reitit/[slug]`, …)
- `config/`: all tunable values. `app-config.ts` (defaults + Zod schema, overridable per section via the `app_config` table), `ai.ts` (provider/models), later `place-types.ts`.
- `lib/`: server/client helpers. `lib/supabase/{server,browser,admin}.ts`, `lib/config/get-app-config.ts`, `lib/env.ts`.
- `messages/fi.json`: all user-facing text.
- `supabase/migrations/`: SQL migrations, timestamp-prefixed, applied in order.
- `scripts/`: DB scripts and config printer (`tsx`), weekly import (`scripts/import/`, Python), experiments.
- `data/`: local downloads (OSM extracts). Git-ignored.

## Code conventions

- **Language**: code, comments, identifiers and DB names in English. **All user-visible text in Finnish via i18n keys** (`getTranslations` / `useTranslations`), never inline strings.
- **No magic numbers**: weights, thresholds, limits, distances and cache times come from `config/app-config.ts` (or `getAppConfig()` at runtime). AI model names come from `config/ai.ts`.
- **Secrets**: never print, log or commit values from `.env.local`. `SUPABASE_SECRET_KEY` and AI keys are server-only (`import "server-only"`). Keep `.env.example` in sync when adding variables.
- **Database**: every schema change is a new migration file. Supabase has automatic API grants **off** and RLS **on** by default, so every migration that creates a table must:
  1. `alter table … enable row level security;`
  2. `revoke all … from anon, authenticated;` then grant exactly what is needed (public data: `select` to `anon, authenticated`; user data: via policies scoped to `auth.uid()`; writes through server-side functions or `service_role`);
  3. `grant … to service_role` for server access;
  4. add explicit policies (or a comment saying why there are none).
- Geometries in EPSG:4326; compute distances/areas in EPSG:3067 when needed.
- Validate all AI output with Zod. Prompts live in `lib/ai/prompts/`. AI calls only from the server.
- Design tokens are in `app/globals.css` (`@theme`): `moss`, `ember`, `birch`, `granite`, `lake`, `ink`, difficulty colours; fonts `font-heading` (Fraunces) and `font-sans` (Inter). Keep WCAG AA: use `text-ink` on `bg-ember`, and don't use `lake`/`ember` for body text. Difficulty is always shown with a text label, never colour alone.
- Wrap browser storage access in try/catch.
- Before finishing a change: `npm run lint && npm run typecheck && npm run build`.
