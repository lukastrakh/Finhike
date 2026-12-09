import { readFileSync } from "node:fs";
import { Client } from "pg";
import { mergeAppConfig } from "../../lib/config/merge-app-config";
import { normalizeParams, paramsHash, routeSearchSchema } from "../../lib/routes/params";
const AREAS: Record<string, { lon: number; lat: number }> = { tampere: { lon: 23.761, lat: 61.498 }, koli: { lon: 29.98, lat: 63.1 } };
const mig = readFileSync("supabase/migrations/20261216000003_search_speed.sql", "utf8");
async function run(area: string, nights: number, radiusKm: number, tag: string, timeoutMs?: number) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const { rows } = await c.query("select key, value from public.app_config");
  const config = mergeAppConfig(rows);
  if (timeoutMs) config.routing.searchTimeoutMs = timeoutMs;
  const p = normalizeParams(routeSearchSchema(config).parse({ ...AREAS[area], radiusKm, nights, difficulty: "any", overnightTypes: ["hut", "lean_to", "camp_site", "wild_camp"], shape: "any", season: "summer", nearWater: false }));
  await c.query("begin");
  await c.query(mig);
  await c.query("set local statement_timeout = '8s'");
  const t = Date.now();
  try {
    const r = await c.query("select public.search_routes($1, $2, $3) s", [p, paramsHash(p, config) + "bench", config]);
    const s = r.rows[0].s;
    const e = await c.query("select expires_at - now() as ttl from route_searches where params_hash = $1", [paramsHash(p, config) + "bench"]);
    console.log(tag, area, nights, radiusKm, Date.now() - t, "ms", s.timed_out, s.route_ids.length, JSON.stringify(s.stats.timings), JSON.stringify(e.rows[0].ttl));
  } catch (e) { console.log(tag, area, radiusKm, "ERR", (e as Error).message, Date.now() - t); }
  await c.query("rollback"); await c.end();
}
const [area, nights] = [process.argv[2] ?? "koli", Number(process.argv[3] ?? 1)];
(async () => {
  await Promise.all([run(area, nights, 15, "near"), run(area, nights, 50, "full")]);
  await run(area, nights, 50, "forced-timeout", 3600);
})();
