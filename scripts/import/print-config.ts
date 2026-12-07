/**
 * Prints the effective import configuration as JSON for the Python import
 * (scripts/import/run.py): app config (defaults + app_config overrides from
 * the database) and the source type mappings from config/place-types.ts.
 *
 *   npx tsx scripts/import/print-config.ts > data/import/config.json
 *
 * Needs DATABASE_URL in the environment.
 */
import { Client } from "pg";

import * as placeTypes from "../../config/place-types";
import { mergeAppConfig } from "../../lib/config/merge-app-config";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ key: string; value: unknown }>("select key, value from public.app_config");
    process.stdout.write(JSON.stringify({ app: mergeAppConfig(rows), placeTypes }, null, 2) + "\n");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
