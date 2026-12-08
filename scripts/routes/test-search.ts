/**
 * Runs the route builder (public.search_routes) for test areas and prints
 * how many routes each search finds, by shape and difficulty, with timings.
 * Results are stored like real searches (routes + route_searches).
 *
 *   npx tsx --env-file=.env.local scripts/routes/test-search.ts [area…]
 *
 * Needs DATABASE_URL.
 */
import { Client } from "pg";

import { mergeAppConfig } from "../../lib/config/merge-app-config";
import { type Difficulty, normalizeParams, paramsHash, routeSearchSchema } from "../../lib/routes/params";

const AREAS: Record<string, { lon: number; lat: number }> = {
  tampere: { lon: 23.761, lat: 61.498 },
  nuuksio: { lon: 24.5, lat: 60.31 },
  koli: { lon: 29.98, lat: 63.1 },
};
const NIGHTS = [0, 1, 2];
const DIFFICULTIES: Difficulty[] = ["easy", "moderate", "hard"];

type Search = {
  route_ids: string[];
  timed_out: boolean;
  stats: { counts: Record<string, number>; timings: Record<string, number> };
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const areas = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(AREAS);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ key: string; value: unknown }>("select key, value from public.app_config");
    const config = mergeAppConfig(rows);
    const schema = routeSearchSchema(config);

    for (const area of areas) {
      const centre = AREAS[area];
      if (!centre) throw new Error(`unknown area ${area}`);
      console.log(`\n== ${area} (${centre.lat}, ${centre.lon}), radius ${config.routing.maxSearchRadiusKm} km`);
      for (const nights of NIGHTS) {
        for (const difficulty of DIFFICULTIES) {
          const params = normalizeParams(
            schema.parse({
              ...centre,
              radiusKm: config.routing.maxSearchRadiusKm,
              nights,
              difficulty,
              overnightTypes: ["hut", "lean_to", "camp_site", "wild_camp"],
              shape: "any",
            }),
          );
          const hash = paramsHash(params, config);
          const t = Date.now();
          const res = await client.query<{ r: Search }>("select public.search_routes($1, $2, $3) as r", [
            params,
            hash,
            config,
          ]);
          const ms = Date.now() - t;
          const r = res.rows[0].r;
          const { rows: routes } = await client.query<{
            route_shape: string;
            n: string;
            km: string;
            score: string;
            wild: string;
          }>(
            `select route_shape, count(*) n, round(avg(length_km)::numeric, 1) km, round(avg(score_final)::numeric) score,
                    sum((select count(*) from public.route_stages s where s.route_id = r.id
                         and s.overnight_type = 'wild_camp')) wild
             from public.routes r where id = any($1::uuid[]) group by route_shape order by route_shape`,
            [r.route_ids],
          );
          const shapes = routes.map((x) => `${x.route_shape} ${x.n} (≈${x.km} km, score ${x.score}, wild nights ${x.wild})`);
          console.log(
            `${nights} nights, ${difficulty.padEnd(8)}: ${String(r.route_ids.length).padStart(2)} routes` +
              ` in ${ms} ms${r.timed_out ? " (TIMED OUT)" : ""}` +
              `  [candidates ${r.stats.counts.candidates}, after filters ${r.stats.counts.after_filters},` +
              ` starts ${r.stats.counts.starts}]` +
              (shapes.length ? `\n     ${shapes.join("; ")}` : ""),
          );
        }
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
