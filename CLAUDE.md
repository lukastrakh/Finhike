# CLAUDE.md

@AGENTS.md

**[SPEC.md](SPEC.md) is the source of truth for this project.** Read it before any work. Build in the order of its "Vaiheistus ja hyväksymiskriteerit" section and don't start a phase before the previous one's acceptance criteria pass. If SPEC.md conflicts with reality (an API changed, a free-tier limit is exceeded, a model is retired), stop and ask. Never work around it silently.

**Project notes (`muistio/`, Obsidian, git-ignored, only on the owner's machine):** at the start of every task read `muistio/Home.md` and `muistio/Päätökset.md`. At the end of every task update `muistio/Lokikirja/YYYY-MM-DD.md` (one file per work day: what was done), `muistio/Tehtävät.md` (open fixes and next steps) and `muistio/Päätökset.md` (design and product decisions with dates). Write the notes in Finnish as plain markdown linked with `[[links]]`. Bugs and gaps found on the site are tracked one per note in `muistio/Viat/` (index `muistio/Viat.md`): when you fix one, set its status to korjattu with the date and a short description of the fix (commit), tick it in `Viat.md` and move it under *Korjatut*; add newly found bugs as new notes with the next number. SPEC.md stays the technical specification; the notes hold decisions, tasks and ideas (`muistio/Ideat.md`). If `muistio/` is missing (e.g. a fresh clone), skip this.

Finhike.fi is a Finland-wide hiking service: shelters and huts on a map, automatically built and scored multi-day routes, and an AI-generated gear list.

## Stack

- Next.js 16 (App Router, Cache Components on) + TypeScript + Tailwind CSS 4. This Next.js version differs from older ones: read `node_modules/next/dist/docs/` before writing Next.js code (e.g. Middleware is now `proxy.ts`).
- next-intl: Finnish only for now (`messages/fi.json`), no locale routing. English comes in phase 3.
- Supabase: Postgres + PostGIS + pgRouting, Auth (phase 2), Storage. Everything lives in this one project; no own servers.
- Routing graph: marked hiking/outdoor routes only (Lipas routes + OSM route=hiking/foot) plus ≤1000 m connector paths to overnight sites and wild-camp vertices (see SPEC "Reitityskokeen tulokset"). Route builder, difficulty and scoring are Postgres functions (`supabase/migrations/*_route_builder.sql`) fed the app config as jsonb.
- MapLibre GL JS 6 with the MML background map recoloured dark server-side on every map (palette in `config/map-style.ts`: charcoal land, grey-blue water, off-white labels; ember only for routes and the selected place; small zooms show only routes and national parks, places from `map.overnightMinZoom`), also on light pages (`app/api/map/style`, `lib/map/mml-style.ts`; `?theme=light` keeps MML colours). Tiles: own route handlers under `app/api/map/` (MML proxy, PostGIS MVT). The MapLibre worker is copied to `public/maplibre/` on `npm install` (postinstall) because the bundler does not emit it.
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
npx tsx --env-file=.env.local scripts/home/pick-example.ts <route-slug> <YYYY-MM-DD> [key]   # key: home (default) or a home.planExampleKeys value
# gear list test suite (real AI, ~20 smart-model calls); run after every change to lib/ai/prompts/gear-list.ts
npm run test:gear [scenario-id…]
```

## Layout

- `app/`: routes (Finnish URL paths per SPEC: `/suunnittele` (trip search + results), `/kartta`, `/kohteet/[id]`, `/reitit/[slug]`, `/opas`, `/tietoa`, …; `/omat`, `/kirjaudu`, `/yhteistyo`, `/tietosuoja`, `/kayttoehdot` are "coming soon" placeholders); `app/api/map/` map tiles (places, routes, national parks), style and glyphs; `app/api/kartta/` /kartta area list (`alue`) and place card (`kohde/[id]`); `app/api/haku/` search results, AI query parsing (`tulkitse`) and geocoding (`paikka`); `app/api/varustelista` gear lists (NDJSON progress stream), shared at `/varustelista/[token]`; `app/api/kumppani/[id]` partner product click counter + redirect
- `components/`: shared UI (site header/footer, category icon, `scroll-to-hash`), `components/nav/` (desktop nav with dropdowns, mobile bottom bar, angular nav icons), `components/pages/coming-soon.tsx`, `components/home/` (home sections: example plan, example route map, "Retkeile Suomessa" place list), `components/seo/json-ld.tsx`, `components/photo.tsx` (own photos as `<picture>`, AVIF/WebP, lazy unless hero; no fades, blurs, vignettes or filters on photos (an even shade under text, like the home trail photo, is allowed); `straighten`/`region` in `config/photos.ts` fix tilted horizons and crop to part of a photo), `components/use-in-view.ts` (lazy work such as loading MapLibre), `components/map/` (MapLibre client components, incl. the home `nearby-map`), `components/routes/` (route page map, elevation profile, `route-sketch` SVG route drawing), `components/gear/` (gear list form, list view, ticks in localStorage) and `components/search/` (trip search: `useTripSearch` hook with URL state (`targetPath` sends a search from another page to `/suunnittele`), search box, `plan-search` for `/suunnittele`, `FilterBar` filter menus (bottom sheet on phones), `plan-examples` (three stored example plans), result list with the sticky `results-map`)
- `config/`: all tunable values. `site.ts` (base URL from `NEXT_PUBLIC_SITE_URL`, used for canonical, OG, sitemap, JSON-LD), `navigation.ts` (guide topics, sports: add a sport with one line, coming-soon pages), `typical-weather.ts` (month × region weather for gear lists), `app-config.ts` (defaults + Zod schema, overridable per section via the `app_config` table), `ai.ts` (provider/models), `place-types.ts` (categories, source type codes), `map-style.ts` (MML endpoints, dark recolouring), `regions.ts` (maakunnat for the home place list), `photos.ts` (site photos: source file, crops, widths; guide section photos).
- `lib/`: server/client helpers. `lib/supabase/{server,browser,admin,public}.ts` (`public` = anon without cookies, for `use cache`), `lib/config/{get-app-config,cached-app-config}.ts`, `lib/env.ts`, `lib/map/` (MapLibre setup, dark style, tiles), `lib/places/` (place page data), `lib/routes/` (route search params, cache key, `searchRoutes()` → `public.search_routes`, route page data `getRouteDetails()` → `public.route_details`, AI description, display title, cached official route count `count.ts`), `lib/gear/` (gear list: FMI weather, route input, generation, cache/store/share, partner products shown under rows by `item_key`, never given to the AI), `lib/search/` (trip search: URL filters `filters.ts`, AI query parsing, MML geocoding, results via `public.search_route_results`), `lib/home/example.ts` (home example from `featured_examples`), `lib/home/explore.ts` (parks with routes, top routes), `lib/seo/` (`pageMetadata()` for title/description/canonical/OG, share image), `lib/ai/` (provider-neutral structured output, prompts in `lib/ai/prompts/`, calls logged to `ai_calls`).
- `messages/fi.json`: all user-facing text.
- `supabase/migrations/`: SQL migrations, timestamp-prefixed, applied in order.
- `scripts/`: DB scripts and config printer (`tsx`), weekly import (`scripts/import/`, Python), experiments.
- `data/`: local downloads (OSM extracts). Git-ignored.
- `kuvat/`: original photos, git-ignored. `npx tsx scripts/images/optimize.ts [slug…]` writes cropped AVIF/WebP copies without metadata to `public/kuvat/` (HEIC: convert to PNG first with `sips`, sharp cannot decode it); alt texts in `messages/fi.json` (`photos`).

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
- Two fixed themes on the same components (decision 9.12.2026): dark brand (header, footer, home hero, photo sections, "Minne seuraavaksi?", map sidebar) and warm light for the pages people use (`<main className="theme-light …">` on /suunnittele, routes, places, gear list, guide, about, coming soon; light home sections are wrapped in `theme-light`). No theme switcher, no prefers-color-scheme. Shades are CSS variables in `app/globals.css` (`:root, .theme-dark` and `.theme-light`), exposed as Tailwind colours: surfaces `night`, `forest`, `canopy`, borders `line`, `line-strong`, text `snow`, `mist`, `stone`, `ember` (button fill), `accent` (orange text, links, focus: always use `text-accent`, never `text-ember`), `aurora`, `lichen`, `lake`, `ink` (text on ember, always dark). Inverse buttons/chips: `bg-snow text-night`; ember buttons: `bg-ember text-ink hover:bg-snow hover:text-night`. No contour textures; aurora glow only in the header and "Minne seuraavaksi?"; no gradient backgrounds (shade over photos behind text is fine). Fonts: `font-heading` (Archivo Expanded) and `font-sans` (Inter). Uppercase only in page headings (h1); small labels use `label-sm`; no small eyebrow labels above headings. Square corners, no rounded boxes, no borders on cards/panels (inputs and secondary buttons keep theirs). Copy and headings: short, concrete Finnish, one thing per heading, no wordplay or marketing phrases. Keep WCAG AA in both themes. Difficulty is shown with `DifficultyMark` (1–3 rising bars, `components/difficulty-mark.tsx`) and always a text label; no traffic-light colours. Pages with a top photo mark it `data-nav-overlay`: the header is then fixed and transparent over it (white links via the `over-photo:` variant) until it scrolls past (`components/nav/header-scroll-state.tsx`). Map icons: `lib/map/category-icons.ts` (also used by `components/category-icon.tsx`).
- Layout width: wrap page sections in the `page-wrap` utility (`app/globals.css`), not `max-w-*`. Below `lg` a fixed bottom nav takes `--bottom-nav-h` (body has matching bottom padding; full-height views subtract it).
- AI calls from URLs: `/suunnittele?q=` goes through `/api/haku/tulkitse` (ai_cache, then per-IP limit). Known bots (`lib/bots.ts`) never trigger AI calls; `proxy.ts` redirects old home search URLs (`/?q=…`) to `/suunnittele` (308) and adds `X-Robots-Tag: noindex` to search URLs.
- SEO: every page sets metadata through `pageMetadata()` (`lib/seo/metadata.ts`): Finnish title (layout template adds "| Finhike"), description, canonical path. Expiring or private pages get `noindex`. Only permanent pages go into `app/sitemap.ts`.
- MapLibre CSS sets `.maplibregl-map { position: relative }`: size map containers with `h-full w-full`, not `absolute inset-0`.
- Wrap browser storage access in try/catch.
- Before finishing a change: `npm run lint && npm run typecheck && npm run build`.

## Working with subagents (keep usage low)

Project subagents live in `.claude/agents/`. The main session plans and delegates; it does not read long files or logs itself.

- `etsija` (Haiku, read-only): find where code lives before editing.
- `korjaaja` (Sonnet): implement one scoped fix (e.g. one `muistio/Viat` item). Several can run in parallel only when their files do not overlap.
- `tarkastaja` (Haiku): lint + typecheck + build, reports only failures. Run once after a batch of fixes, not after every edit.
- `ulkoasu` (Sonnet, low effort): screenshots and design-rule check, only when visible UI changed.
- `kirjuri` (Haiku): update `muistio/` (Viat, Lokikirja, Tehtävät, Päätökset) at the end of the task.

Rules: batch related fixes into one task; no screenshots or browser checks unless UI changed or the user asks; keep replies to the user short (what changed, what is left); start a new session for a new topic instead of continuing a long one. Use Opus only for hard algorithmic work (route builder, search ranking, SQL performance); everything else runs on Sonnet or Haiku.
