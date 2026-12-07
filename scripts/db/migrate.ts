/**
 * Applies supabase/migrations/*.sql in order, each in its own transaction,
 * and records them in supabase_migrations.schema_migrations (the same table
 * the Supabase CLI uses, so `supabase db push` stays compatible later).
 *
 * Usage: npm run db:migrate          (reads DATABASE_URL from .env.local)
 *        npm run db:migrate -- --dry (list pending migrations only)
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { Client } from "pg";

const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

async function main() {
  const dry = process.argv.includes("--dry");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`
      create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (
        version text primary key,
        statements text[],
        name text
      );
    `);
    const { rows } = await client.query<{ version: string }>(
      "select version from supabase_migrations.schema_migrations",
    );
    const applied = new Set(rows.map((r) => r.version));

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((f) => /^\d+_.+\.sql$/.test(f))
      .sort();

    let count = 0;
    for (const file of files) {
      const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
      if (applied.has(version)) continue;
      const name = rest.join("_");
      if (dry) {
        console.log(`pending  ${file}`);
        continue;
      }
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      process.stdout.write(`applying ${file} … `);
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query(
          "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
          [version, name, [sql]],
        );
        await client.query("commit");
        console.log("ok");
        count++;
      } catch (err) {
        await client.query("rollback");
        console.log("FAILED");
        throw err;
      }
    }
    if (!dry) console.log(count ? `${count} migration(s) applied` : "up to date");
  } finally {
    await client.end();
  }
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
