/**
 * Stores the home page example (SPEC "Etusivu"): a real route from the
 * database and a real gear list made for it through the app's own API.
 *
 * Usage (dev server running):
 *   npx tsx --env-file=.env.local scripts/home/pick-example.ts <route-slug> <start-date YYYY-MM-DD> [key]
 * key: featured_examples.key, default "home" (the /suunnittele examples use the keys in
 * config/app-config.ts plan.exampleKeys).
 * Optional BASE_URL (default http://localhost:3000).
 *
 * The route is copied into public.featured_examples because generated routes
 * expire; the gear list stays in gear_lists under its share token.
 */
import { Client } from "pg";

const LINE_SIMPLIFY_DEG = 0.0004; // ~40 m: enough for a small map, keeps the row small
const GROUP = { adults: 2, children: 0, dog: false, experience: "some" } as const;

async function main() {
  const [slug, startDate, key = "home"] = process.argv.slice(2);
  if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(startDate ?? "")) {
    throw new Error("usage: pick-example.ts <route-slug> <YYYY-MM-DD> [key]");
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const baseUrl = process.env.BASE_URL ?? "http://localhost:3000";

  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query(
      `select r.slug, r.name, r.days, r.length_km, r.ascent_m, r.difficulty, r.route_shape, r.score_final,
              st_asgeojson(st_simplify(r.geom, $2))::jsonb -> 'coordinates' as line,
              array[st_xmin(r.geom), st_ymin(r.geom), st_xmax(r.geom), st_ymax(r.geom)] as bbox,
              coalesce((
                select jsonb_agg(jsonb_build_object(
                  'id', p.id, 'name', p.name, 'type', s.overnight_type, 'category', p.category, 'day', s.day_no,
                  'km', round((select sum(s2.length_km) from public.route_stages s2
                               where s2.route_id = r.id and s2.day_no <= s.day_no)::numeric, 1),
                  'point', st_asgeojson(s.end_point)::jsonb -> 'coordinates'
                ) order by s.day_no)
                from public.route_stages s left join public.places p on p.id = s.end_place_id
                where s.route_id = r.id and s.overnight_type is not null
              ), '[]'::jsonb) as overnights
       from public.routes r where r.slug = $1`,
      [slug, LINE_SIMPLIFY_DEG],
    );
    const r = rows[0];
    if (!r) throw new Error(`route ${slug} not found`);

    // A real list through the app's own flow (one smart-model call).
    const res = await fetch(`${baseUrl}/api/varustelista`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, nights: null, startDate, ...GROUP }),
    });
    if (!res.ok || !res.body) throw new Error(`gear list request failed: ${res.status}`);
    let token: string | null = null;
    for (const line of (await res.text()).split("\n").filter(Boolean)) {
      const msg = JSON.parse(line);
      if (msg.type === "result") {
        if (msg.status !== "stored") throw new Error(`gear list: ${msg.status}`);
        token = msg.token;
      }
      if (msg.type === "error") throw new Error("gear list: AI call failed");
    }
    if (!token) throw new Error("gear list: no token");

    const route = {
      slug: r.slug,
      name: r.name,
      days: r.days,
      nights: r.days - 1,
      lengthKm: Number(r.length_km),
      ascentM: r.ascent_m == null ? null : Number(r.ascent_m),
      difficulty: r.difficulty,
      shape: r.route_shape,
      score: r.score_final == null ? null : Math.round(Number(r.score_final)),
      startDate,
      overnights: r.overnights,
      line: r.line,
      bbox: r.bbox.map(Number),
    };
    await db.query(
      `insert into public.featured_examples (key, route, gear_list_token) values ($3, $1, $2)
       on conflict (key) do update set route = excluded.route, gear_list_token = excluded.gear_list_token, created_at = now()`,
      [route, token, key],
    );
    console.log(`stored example ${key}: ${slug}, ${route.line.length} line points, gear list ${token}`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
