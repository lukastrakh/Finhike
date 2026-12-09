/**
 * Rewrites the stored shape (loop / out_and_back / point_to_point) of official
 * routes with public.reshape_official_routes and the current app config. Run
 * after a migration that changes public.official_route_shape (the weekly
 * import also recomputes shapes).
 *
 *   npx tsx --env-file=.env.local scripts/routes/reshape-official.ts
 *
 * Needs DATABASE_URL.
 */
import { Client } from "pg";

import { mergeAppConfig } from "../../lib/config/merge-app-config";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ key: string; value: unknown }>("select key, value from public.app_config");
    const config = mergeAppConfig(rows);
    const res = await client.query<{ n: number }>("select public.reshape_official_routes($1::jsonb) as n", [config]);
    const shapes = await client.query<{ route_shape: string; count: string }>(
      "select route_shape, count(*) from public.routes where kind = 'official' group by 1 order by 1",
    );
    console.log(`${res.rows[0].n} official route shape(s) changed`);
    for (const s of shapes.rows) console.log(`  ${s.route_shape}: ${s.count}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
