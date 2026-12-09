import { Client } from "pg";
import fs from "fs";
import { mergeAppConfig } from "../../lib/config/merge-app-config";
async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const { rows } = await c.query("select key, value from public.app_config");
  const cfg = mergeAppConfig(rows);
  const mig = process.argv[2] ? fs.readFileSync(process.argv[2], "utf8") : "";
  const q = fs.readFileSync(process.argv[3], "utf8");
  await c.query("begin");
  try {
    if (mig) await c.query(mig);
    const parts = q.split(/^-- ##$/m);
    for (const p of parts) {
      const t0 = Date.now();
      const r = await c.query(p, p.includes("$1") ? [cfg] : []);
      console.log(`-- ${Date.now() - t0} ms`);
      console.log(JSON.stringify(r.rows, null, 1).slice(0, 6000));
    }
  } catch (e) { console.error("ERR", (e as Error).message, (e as { position?: string }).position ?? ""); }
  await c.query("rollback");
  await c.end();
}
main();
