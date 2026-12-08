# CLAUDE.md

@AGENTS.md

**[SPEC.md](SPEC.md) is the source of truth for this project.** Read it before any work. Build in the order of its "Vaiheistus ja hyväksymiskriteerit" section and don't start a phase before the previous one's acceptance criteria pass. If SPEC.md conflicts with reality (an API changed, a free-tier limit is exceeded, a model is retired), stop and ask. Never work around it silently.

Finhike.fi is a Finland-wide hiking service: shelters and huts on a map, automatically built and scored multi-day routes, and an AI-generated gear list.

## Stack

- Next.js 16 (App Router, Cache Components on) + TypeScript + Tailwind CSS 4. This Next.js version differs from older ones: read `node_modules/next/dist/docs/` before writing Next.js code (e.g. Middleware is now `proxy.ts`).
- next-intl: Finnish only for now (`messages/fi.json`), no locale routing. English comes in phase 3.
- Supabase: Postgres + PostGIS + pgRouting, Auth (phase 2), Storage. Everything lives in this one project; no own servers.
- Routing graph: marked hiking/outdoor routes only (Lipas routes + OSM route=hiking/foot) plus ≤1000 m connector paths to overnight sites and wild-camp vertices (see SPEC "Reitityskokeen tulokset"). Route builder, difficulty and scoring are Postgres functions (`supabase/migrations/*_route_builder.sql`) fed the app config as jsonb.
- MapLibre GL JS 6 with the MML background map recoloured dark server-side (`app/api/map/style`). Tiles: own route handlers under `app/api/map/` (MML proxy, PostGIS MVT). The MapLibre worker is copied to `public/maplibre/` on `npm install` (postinstall) because the bundler does not emit it.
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
# route builder test searches (Tampere, Nuuksio, Koli; 0–2 nights × difficulty); stores results like real searches
npx tsx --env-file=.env.local scripts/routes/test-search.ts [tampere|nuuksio|koli]
# home page example (real route + real gear list, dev server running)
npx tsx --env-file=.env.local scripts/home/pick-example.ts <route-slug> <YYYY-MM-DD>
# gear list test suite (real AI, ~20 smart-model calls); run after every change to lib/ai/prompts/gear-list.ts
npm run test:gear [scenario-id…]
```

## Layout

- `app/`: routes (Finnish URL paths per SPEC: `/kartta`, `/kohteet/[id]`, `/reitit/[slug]`, `/opas`, `/tietoa`, …; `/omat`, `/kirjaudu`, `/yhteistyo`, `/tietosuoja`, `/kayttoehdot` are "coming soon" placeholders); `app/api/map/` map tiles, style and glyphs; `app/api/haku/` search results, AI query parsing (`tulkitse`) and geocoding (`paikka`); `app/api/varustelista` gear lists (NDJSON progress stream), shared at `/varustelista/[token]`; `app/api/kumppani/[id]` partner product click counter + redirect
- `components/`: shared UI (site header/footer, category icon, `scroll-to-hash`), `components/nav/` (desktop nav with dropdowns, mobile bottom bar, angular nav icons), `components/pages/coming-soon.tsx`, `components/home/` (home sections: how-it-works trail, auto gear list, reveal animation, typing query, example route map), `components/seo/json-ld.tsx`, `components/photo.tsx` (own photos as `<picture>`, AVIF/WebP, lazy unless hero; home photo breaks use `photo-fade-y` (top/bottom fade only), guide photos `photo-fade` (all edges)), `components/use-in-view.ts` (lazy work such as loading MapLibre), `components/map/` (MapLibre client components, incl. the home `nearby-map`), `components/routes/` (route page map, elevation profile), `components/gear/` (gear list form, list view, ticks in localStorage) and `components/search/` (trip search: `useTripSearch` hook with URL state, search box, filter chips/panel, result cards)
- `config/`: all tunable values. `site.ts` (base URL from `NEXT_PUBLIC_SITE_URL`, used for canonical, OG, sitemap, JSON-LD), `navigation.ts` (guide topics, sports: add a sport with one line, coming-soon pages), `typical-weather.ts` (month × region weather for gear lists), `app-config.ts` (defaults + Zod schema, overridable per section via the `app_config` table), `ai.ts` (provider/models), `place-types.ts` (categories, source type codes), `map-style.ts` (MML endpoints, dark recolouring), `photos.ts` (site photos: source file, crops, widths; guide section photos).
- `lib/`: server/client helpers. `lib/supabase/{server,browser,admin,public}.ts` (`public` = anon without cookies, for `use cache`), `lib/config/{get-app-config,cached-app-config}.ts`, `lib/env.ts`, `lib/map/` (MapLibre setup, dark style, tiles), `lib/places/` (place page data), `lib/routes/` (route search params, cache key, `searchRoutes()` → `public.search_routes`, route page data `getRouteDetails()` → `public.route_details`, AI description, display title, cached official route count `count.ts`), `lib/gear/` (gear list: FMI weather, route input, generation, cache/store/share, partner products shown under rows by `item_key`, never given to the AI), `lib/search/` (trip search: URL filters `filters.ts`, AI query parsing, MML geocoding, results via `public.search_route_results`), `lib/home/example.ts` (home example from `featured_examples`), `lib/seo/` (`pageMetadata()` for title/description/canonical/OG, share image), `lib/ai/` (provider-neutral structured output, prompts in `lib/ai/prompts/`, calls logged to `ai_calls`).
- `messages/fi.json`: all user-facing text.
- `supabase/migrations/`: SQL migrations, timestamp-prefixed, applied in order.
- `scripts/`: DB scripts and config printer (`tsx`), weekly import (`scripts/import/`, Python), experiments.
- `data/`: local downloads (OSM extracts). Git-ignored.
- `kuvat/`: original photos, git-ignored. `npx tsx scripts/images/optimize.ts` writes cropped AVIF/WebP copies without metadata to `public/kuvat/`; alt texts in `messages/fi.json` (`photos`).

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
- Dark theme (front-page sketch, decision 7.12.2026). Design tokens are in `app/globals.css` (`@theme`): surfaces `night`, `forest`, `canopy`, borders `line`, `line-strong`, text `snow`, `mist`, `stone`, accents `ember`, `aurora`, `lichen`, `lake`, `ink` (text on ember/snow), difficulty colours. Fonts: `font-heading` (Archivo Expanded) and `font-sans` (Inter). Uppercase only in page headings (h1); small labels use `label-sm`; no small eyebrow labels above headings. Square corners, no rounded boxes, no borders on cards/panels (inputs and secondary buttons keep theirs). Copy: short, concrete Finnish, no marketing phrases. Keep WCAG AA: use `text-ink` on `bg-ember` and `bg-snow`. Difficulty is always shown with a text label, never colour alone. Map icons: `lib/map/category-icons.ts` (also used by `components/category-icon.tsx`).
- Layout width: wrap page sections in the `page-wrap` utility (`app/globals.css`), not `max-w-*`. Below `lg` a fixed bottom nav takes `--bottom-nav-h` (body has matching bottom padding; full-height views subtract it).
- AI calls from URLs: `/?q=` goes through `/api/haku/tulkitse` (ai_cache, then per-IP limit). Known bots (`lib/bots.ts`) never trigger AI calls; `proxy.ts` adds `X-Robots-Tag: noindex` to `?q=` URLs.
- SEO: every page sets metadata through `pageMetadata()` (`lib/seo/metadata.ts`): Finnish title (layout template adds "| Finhike"), description, canonical path. Expiring or private pages get `noindex`. Only permanent pages go into `app/sitemap.ts`.
- MapLibre CSS sets `.maplibregl-map { position: relative }`: size map containers with `h-full w-full`, not `absolute inset-0`.
- Wrap browser storage access in try/catch.
- Before finishing a change: `npm run lint && npm run typecheck && npm run build`.
