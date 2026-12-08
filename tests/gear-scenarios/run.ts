/**
 * Gear list test suite (SPEC "Varustelista", Testisarja). Calls the real AI
 * (tier smart) for every scenario and fails if a required item is missing or
 * only optional, the list is too long or short, too much is "essential",
 * shared gear is repeated, or a backup tent is more than optional on roofed
 * nights.
 * Run it whenever lib/ai/prompts/gear-list.ts changes:
 *
 *   npm run test:gear [scenario-id…]
 *
 * Needs .env.local (AI key; calls are logged to ai_calls). Outputs are saved
 * to tests/gear-scenarios/output/ for review (git-ignored).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { defaultAppConfig } from "../../config/app-config";
import type { GearItemKey } from "../../lib/ai/prompts/gear-list";
import { generateGearList } from "../../lib/gear/generate";
import type { GearResult } from "../../lib/gear/types";
import { scenarios, type Scenario } from "./scenarios";

const CONCURRENCY = 4;
const OUTPUT_DIR = path.join(import.meta.dirname, "output");
/** Midsummer: no darkness, so no headlamp required. */
const NO_DARK_DAYLIGHT_H = 20;
/** Day trips on days shorter than this need a headlamp. */
const SHORT_DAY_H = 10;
const REQUIRED_CATEGORIES = ["clothing", "water", "kitchen", "first_aid", "navigation", "emergency", "hygiene"] as const;
/** Allowed list length (all tiers) by nights, plus room for children and dog rows. */
const ROWS_BY_NIGHTS: Record<number, [number, number]> = { 0: [10, 28], 1: [18, 38], 2: [22, 38], 3: [22, 40] };
const ROWS_EXTRA_CHILDREN = 4;
const ROWS_EXTRA_DOG = 4;
/** "Välttämätön" only for the truly necessary. */
const MAX_ESSENTIAL = 20;
const MAX_ESSENTIAL_SHARE = 0.65;
/** Shared gear: one per group up to this many people. */
const SHARED_GROUP_MAX = 4;
const SHARED: GearItemKey[] = ["first_aid_kit", "stove"];
const SHELTER: GearItemKey[] = ["tent", "tarp"];
const ROOFED_NIGHTS = new Set(["hut", "lean_to"]);

type Check = { ok: boolean; problems: string[]; warnings: string[] };

function check(s: Scenario, r: GearResult): Check {
  const problems: string[] = [];
  const warnings: string[] = [];
  const items = r.categories.flatMap((c) => c.items);
  const keys = new Set(items.map((i) => i.itemKey));
  const matches = (k: GearItemKey | GearItemKey[], key: GearItemKey) => (Array.isArray(k) ? k.includes(key) : k === key);
  const has = (k: GearItemKey | GearItemKey[]) => (Array.isArray(k) ? k.some((x) => keys.has(x)) : keys.has(k));
  const label = (k: GearItemKey | GearItemKey[]) => (Array.isArray(k) ? k.join("|") : k);
  const { inputs } = s;
  const overnight = inputs.route.nights > 0;
  const daylight = inputs.weather.typical.daylightH;
  // Overnight trips need light unless it is midsummer; day trips only on short days.
  const needsLight = overnight ? daylight < NO_DARK_DAYLIGHT_H : daylight < SHORT_DAY_H;

  // Required items: present and not hidden among the optional ones.
  const required: (GearItemKey | GearItemKey[])[] = [
    "first_aid_kit",
    "phone",
    "emergency_app",
    ["map", "offline_map"],
    ...(overnight ? (["sleeping_bag", "sleeping_pad", "power_bank", "water_treatment"] as GearItemKey[]) : []),
    ...(needsLight ? (["headlamp"] as GearItemKey[]) : []),
    ...s.expect,
  ];
  const seen = new Set<string>();
  for (const k of required) {
    const key = label(k);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!has(k)) problems.push(`missing ${key}`);
    else if (!items.some((i) => matches(k, i.itemKey) && i.priority !== "optional")) problems.push(`${key} only optional`);
  }

  // Compact list: length window and a limited essential tier.
  const nights = Math.min(inputs.route.nights, 3);
  const [minRows, maxRowsBase] = ROWS_BY_NIGHTS[nights];
  const maxRows = maxRowsBase + (inputs.group.children ? ROWS_EXTRA_CHILDREN : 0) + (inputs.group.dog ? ROWS_EXTRA_DOG : 0);
  if (items.length < minRows || items.length > maxRows) problems.push(`${items.length} rows, expected ${minRows}–${maxRows}`);
  const essential = items.filter((i) => i.priority === "essential").length;
  if (essential > MAX_ESSENTIAL || essential > items.length * MAX_ESSENTIAL_SHARE) {
    problems.push(`${essential}/${items.length} rows essential`);
  }

  // Shared gear once per group.
  const people = inputs.group.adults + inputs.group.children;
  if (people <= SHARED_GROUP_MAX) {
    for (const key of SHARED) {
      const total = items.filter((i) => i.itemKey === key).reduce((a, i) => a + i.quantity, 0);
      if (total > 1) problems.push(`${key} × ${total} for ${people} people`);
    }
  }

  // Roofed nights only (huts, lean-tos, kotas): a tent or tarp is optional.
  const nightsAt = inputs.route.stages.map((st) => st.overnight).filter((o): o is string => Boolean(o));
  if (nightsAt.length && nightsAt.every((o) => ROOFED_NIGHTS.has(o))) {
    for (const i of items.filter((i) => SHELTER.includes(i.itemKey) && i.priority !== "optional")) {
      problems.push(`${i.itemKey} is ${i.priority} on roofed nights`);
    }
  }

  for (const id of REQUIRED_CATEGORIES) {
    if (!r.categories.find((c) => c.id === id)?.items.length) problems.push(`empty category ${id}`);
  }
  for (const c of r.categories) {
    if (!c.items.length && !c.omittedReason) problems.push(`empty category ${c.id} without a reason`);
  }
  const kids = r.categories.find((c) => c.id === "children")!.items.length;
  const dog = r.categories.find((c) => c.id === "dog")!.items.length;
  if (inputs.group.children > 0 && !kids) problems.push("no items for children");
  if (inputs.group.children === 0 && kids) problems.push("children items without children");
  if (inputs.group.dog && !dog) problems.push("no items for the dog");
  if (!inputs.group.dog && dog) problems.push("dog items without a dog");

  if (r.tips.length < defaultAppConfig.gearList.tipsMin) problems.push(`only ${r.tips.length} tips`);
  for (const p of r.persons.filter((p) => p.role === "adult")) {
    if (!r.totals.byPerson[p.id]) problems.push(`adult ${p.id} carries nothing`);
  }
  warnings.push(`${items.length} rows: ${essential} essential, ${items.filter((i) => i.priority === "recommended").length} recommended, ${items.filter((i) => i.priority === "optional").length} optional`);
  return { ok: problems.length === 0, problems, warnings };
}

async function runOne(s: Scenario) {
  const started = Date.now();
  try {
    const { result, model } = await generateGearList(s.inputs, defaultAppConfig);
    writeFileSync(path.join(OUTPUT_DIR, `${s.id}.json`), JSON.stringify({ scenario: s, model, result }, null, 2));
    return { s, seconds: (Date.now() - started) / 1000, ...check(s, result) };
  } catch (err) {
    return { s, seconds: (Date.now() - started) / 1000, ok: false, problems: [`error: ${err instanceof Error ? err.message : String(err)}`], warnings: [] };
  }
}

async function main() {
  const only = process.argv.slice(2);
  const selected = only.length ? scenarios.filter((s) => only.includes(s.id)) : scenarios;
  if (!selected.length) throw new Error(`no scenarios match: ${only.join(", ")}`);
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const results: Awaited<ReturnType<typeof runOne>>[] = [];
  const queue = [...selected];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const r = await runOne(s);
        results.push(r);
        console.log(`${r.ok ? "PASS" : "FAIL"}  ${s.id} (${r.seconds.toFixed(0)} s)  ${s.description}`);
        for (const p of r.problems) console.log(`        ✗ ${p}`);
        for (const w of r.warnings) console.log(`        · ${w}`);
      }
    }),
  );
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
