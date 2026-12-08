import "server-only";

import type { AppConfig } from "@/config/app-config";
import { generateStructured } from "@/lib/ai";
import {
  gearCategories,
  gearListSchema,
  gearListSystem,
  gearListZod,
  gearPersons,
  type GearCategory,
  type GearListAiOutput,
  type GearPerson,
} from "@/lib/ai/prompts/gear-list";
import type { GearInputs, GearItem, GearResult } from "@/lib/gear/types";

export const GEAR_FEATURE = "gear-list";

/** Item-count window for the prompt: day trips are shorter than overnight trips. */
export function gearItemTarget(inputs: GearInputs, config: AppConfig): [number, number] {
  return inputs.route.nights > 0 ? config.gearList.itemsOvernight : config.gearList.itemsDayTrip;
}

/**
 * One AI gear list for the inputs. No caching or rate limiting here:
 * lib/gear/service.ts does that, and the test suite calls this directly.
 * onItems reports how many list rows the model has written so far (the
 * output streams), for a progress indicator.
 */
export async function generateGearList(
  inputs: GearInputs,
  config: AppConfig,
  onItems?: (count: number) => void,
): Promise<{ result: GearResult; provider: string; model: string }> {
  const persons = gearPersons(inputs.group.adults, inputs.group.children, inputs.group.dog);
  const [itemsMin, itemsMax] = gearItemTarget(inputs, config);
  let lastCount = 0;
  const out = await generateStructured(
    {
      feature: GEAR_FEATURE,
      tier: "smart",
      system: gearListSystem({ tipsMin: config.gearList.tipsMin, tipsMax: config.gearList.tipsMax, itemsMin, itemsMax }),
      user: JSON.stringify(inputs),
      schemaName: "gear_list",
      schema: gearListSchema(),
      maxOutputTokens: config.gearList.maxOutputTokens,
      reasoningEffort: config.gearList.reasoningEffort,
      onText: onItems
        ? (text) => {
            // Every item has exactly one "k" (item key) field in the short schema.
            const count = text.split('"k":').length - 1;
            if (count !== lastCount) {
              lastCount = count;
              onItems(count);
            }
          }
        : undefined,
    },
    gearListZod,
  );
  return { result: finishGearList(out.data, persons, config), provider: out.provider, model: out.model };
}

/**
 * Category order and completeness, item ids, carriers and weight totals.
 * Carriers are assigned here, not by the model: personal items go one per
 * person (a child's item heavier than gearList.childCarryMaxItemG goes to an
 * adult), children's items to the children when light, shared and dog items
 * to whichever adult carries least, heaviest first. Totals count essential
 * and recommended items only.
 */
export function finishGearList(ai: GearListAiOutput, persons: GearPerson[], config: AppConfig): GearResult {
  const adults = persons.filter((p) => p.role === "adult").map((p) => p.id);
  const children = persons.filter((p) => p.role === "child").map((p) => p.id);
  const humans = [...adults, ...children];
  const childMax = config.gearList.childCarryMaxItemG;
  const byPerson: Record<string, number> = Object.fromEntries(persons.map((p) => [p.id, 0]));
  let packG = 0;
  let wornG = 0;

  const categories = gearCategories.map((id) => {
    const found = ai.categories.filter((c) => c.id === id);
    const items: GearItem[] = found.flatMap((c) => c.items).map((item, i) => ({ ...item, id: `${id}-${i}`, carriers: [] }));
    const omittedReason = items.length ? null : (found.find((c) => c.omittedReason)?.omittedReason ?? null);
    return { id, omittedReason, items };
  });

  const lightestAdult = () => adults.reduce((a, b) => (byPerson[b] < byPerson[a] ? b : a));
  const assign = (item: GearItem, category: GearCategory) => {
    const counted = item.priority !== "optional" && !item.worn;
    const carriers = new Map<string, number>();
    const give = (person: string) => {
      carriers.set(person, (carriers.get(person) ?? 0) + 1);
      if (counted) byPerson[person] += item.weightG;
    };
    for (let unit = 0; unit < item.quantity; unit++) {
      if (item.shared || category === "dog") give(lightestAdult());
      else if (category === "children") {
        const child = children[unit % Math.max(children.length, 1)];
        if (child && item.weightG <= childMax) give(child);
        else give(lightestAdult());
      } else {
        const person = humans[unit % humans.length];
        if (!item.worn && children.includes(person) && item.weightG > childMax) give(lightestAdult());
        else give(person);
      }
    }
    item.carriers = [...carriers].map(([person, quantity]) => ({ person, quantity }));
    if (item.priority === "optional") return;
    if (item.worn) wornG += item.weightG * item.quantity;
    else packG += item.weightG * item.quantity;
  };

  // Personal items first, then shared ones heaviest first, so the shared load evens out.
  const all = categories.flatMap((c) => c.items.map((item) => ({ item, category: c.id })));
  const personal = all.filter((x) => !x.item.shared && x.category !== "dog");
  const shared = all
    .filter((x) => x.item.shared || x.category === "dog")
    .sort((a, b) => b.item.weightG * b.item.quantity - a.item.weightG * a.item.quantity);
  for (const { item, category } of [...personal, ...shared]) assign(item, category);

  return {
    categories,
    tips: ai.tips.slice(0, config.gearList.tipsMax),
    persons,
    totals: { packG, wornG, byPerson },
  };
}
