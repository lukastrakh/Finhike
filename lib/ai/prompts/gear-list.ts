/**
 * Gear list (SPEC "Varustelista", tier smart). The model handles every
 * mandatory category, explains an empty one and ranks each item as
 * essential, recommended or optional. Every item has an item_key from a
 * fixed vocabulary (the gear_items table is seeded with the same keys), so
 * the test suite (tests/gear-scenarios) can check the essential gear and
 * partner products can be matched to items. The model never sees partner
 * products.
 *
 * Changing this file? Run the test suite: npm run test:gear
 */
import { z } from "zod";

import type { JsonSchema } from "@/lib/ai/types";

export const gearListVersion = 7;

export const gearCategories = [
  "sleeping",
  "clothing",
  "lighting",
  "water",
  "kitchen",
  "first_aid",
  "navigation",
  "heat_fire",
  "emergency",
  "hygiene",
  "children",
  "dog",
] as const;
export type GearCategory = (typeof gearCategories)[number];

export const gearPriorities = ["essential", "recommended", "optional"] as const;
export type GearPriority = (typeof gearPriorities)[number];

/** Instructions per category (Finnish, for the prompt). */
const categoryBrief: Record<GearCategory, string> = {
  sleeping: "yöpyminen: makuupussi (lämpöluokitus sään mukaan), makuualusta (R-arvo), teltta tai laavukangas yöpymistavan mukaan; päiväretkellä istuinalusta",
  clothing: "vaatetus kerroksittain: aluskerrasto, välikerros, kuorikerros (sadeasu), lämmin takki taukoja ja iltoja varten, pipo, käsineet, sukat, jalkineet",
  lighting: "valaistus: otsalamppu ja varaparistot tai -akku päivän pituuden mukaan",
  water: "vesi ja sen puhdistus: juomapullo, vedenpuhdistus (suodatin, tabletit tai keittäminen; myös talvella sulatettu lumi ja luonnonvesi), vesikanisteri, jos vesipisteitä on harvassa. Puhdistustapa on aina oma water_treatment-rivinsä: jos vesi puhdistetaan keittämällä, kirjaa se silti (esim. keittäminen keittimellä, 0 g)",
  kitchen: "ruoka ja keittiö: retkikeitin, polttoaine, kattila, ruokailuvälineet, termospullo, ruoka ja eväät yhtenä rivinä (food) koko retken painoineen",
  first_aid: "ensiapu: ensiapupakkaus, rakkolaastarit, henkilökohtaiset lääkkeet, punkkipihdit kaudella",
  navigation: "navigointi: paperikartta, kompassi ja offline-kartta puhelimessa (esim. Retkikartta / MML:n kartat)",
  heat_fire: "lämpö ja tulenteko: tulentekovälineet (sytytin, tulitikut vesitiiviisti), puukko, avaruuslakana, talvella lämpöpussit",
  emergency: "hätäyhteydet: puhelin ja 112 Suomi -sovellus aina omina riveinään (sovellus 0 g, emergency_app), varavirtalähde, pilli",
  hygiene: "hygienia ja jätteet: WC-paperi, käsidesi, roskapussi (kaikki jätteet mukaan), hammasharja, hyttyskarkote ja aurinkosuoja kauden mukaan",
  children: "lasten tarpeet: vain jos ryhmässä on lapsia. Lasten omat välipalat (child_snacks) yhteisten eväiden lisäksi, vaihtovaatteet, oma pilli ja heijastin, pimeällä oma lamppu, pienille kantoreppu (child_carrier), mieluisa lelu tai turvaesine (child_comfort_item)",
  dog: "koiran tarpeet: vain jos koira on mukana (talutin, ruoka, vesikuppi, makuualusta, kakkapussit, talvella takki ja tossut)",
};

/** Item keys (gear_items.item_key); "other" for anything else. */
export const gearItemKeys = [
  // sleeping
  "sleeping_bag", "sleeping_pad", "tent", "tarp", "sit_pad",
  // clothing
  "base_layer", "mid_layer", "insulated_jacket", "rain_jacket", "rain_pants", "hiking_pants", "warm_hat", "sun_hat",
  "gloves", "socks", "hiking_boots", "winter_boots", "gaiters", "neck_gaiter", "spare_clothes",
  // lighting
  "headlamp", "spare_batteries",
  // water
  "water_bottle", "water_treatment", "water_container",
  // kitchen
  "stove", "fuel", "cookware", "utensils", "thermos", "food",
  // first aid
  "first_aid_kit", "blister_care", "medications", "tick_remover",
  // navigation
  "map", "compass", "offline_map", "gps",
  // heat and fire
  "fire_starter", "knife", "saw_or_axe", "emergency_blanket", "hand_warmers",
  // emergency
  "phone", "power_bank", "emergency_app", "whistle",
  // hygiene
  "toilet_paper", "hand_sanitizer", "trash_bag", "toiletries", "insect_repellent", "mosquito_net", "sunscreen", "sunglasses",
  // winter travel
  "skis", "snowshoes", "snow_shovel", "ice_picks", "traction_spikes",
  // children
  "child_carrier", "child_snacks", "child_comfort_item",
  // dog
  "dog_leash", "dog_food", "dog_bowl", "dog_sleeping_pad", "dog_jacket", "dog_booties", "dog_poop_bags", "dog_pack",
  // other
  "backpack", "repair_kit", "other",
] as const;
export type GearItemKey = (typeof gearItemKeys)[number];

export type GearPerson = { id: string; role: "adult" | "child" | "dog" };

/** a1…aN, c1…cN, dog: people (and the dog) who carry gear. */
export function gearPersons(adults: number, children: number, dog: boolean): GearPerson[] {
  return [
    ...Array.from({ length: adults }, (_, i) => ({ id: `a${i + 1}`, role: "adult" as const })),
    ...Array.from({ length: children }, (_, i) => ({ id: `c${i + 1}`, role: "child" as const })),
    ...(dog ? [{ id: "dog", role: "dog" as const }] : []),
  ];
}

/**
 * Short item keys keep the streamed output small (every row repeats them),
 * which is most of the generation time. itemZod maps them to full names.
 */
export function gearListSchema(): JsonSchema {
  const item = {
    type: "object",
    additionalProperties: false,
    required: ["n", "k", "q", "g", "p", "w", "s", "t"],
    properties: {
      n: { type: "string", description: "name: varusteen nimi suomeksi" },
      k: { type: "string", enum: gearItemKeys, description: "itemKey: vakiotyyppi" },
      q: { type: "integer", description: "quantity: määrä koko ryhmälle" },
      g: { type: "integer", description: "weightG: paino grammoina yhtä kappaletta kohden" },
      p: { type: "string", enum: gearPriorities, description: "priority: tärkeys" },
      w: { type: "boolean", description: "worn: päällä pidettävä, ei kanneta repussa" },
      s: { type: "boolean", description: "shared: yhteinen koko ryhmälle (true) vai henkilökohtainen (false)" },
      t: { type: "string", description: "note: lyhyt perustelu (enintään 8 sanaa) tai tyhjä" },
    },
  };
  return {
    type: "object",
    additionalProperties: false,
    required: ["categories", "tips"],
    properties: {
      categories: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "omittedReason", "items"],
          properties: {
            id: { type: "string", enum: gearCategories },
            omittedReason: { type: ["string", "null"] },
            items: { type: "array", items: item },
          },
        },
      },
      tips: { type: "array", items: { type: "string" } },
    },
  };
}

const itemZod = z
  .object({
    n: z.string().trim().min(1),
    k: z.enum(gearItemKeys),
    q: z.number().int().min(1),
    g: z.number().int().min(0),
    p: z.enum(gearPriorities),
    w: z.boolean(),
    s: z.boolean(),
    t: z.string().trim(),
  })
  .transform((i) => ({ name: i.n, itemKey: i.k, quantity: i.q, weightG: i.g, note: i.t, priority: i.p, worn: i.w, shared: i.s }));

export const gearListZod = z.object({
  categories: z.array(
    z.object({ id: z.enum(gearCategories), omittedReason: z.string().nullable(), items: z.array(itemZod) }),
  ),
  tips: z.array(z.string().trim().min(1)),
});
export type GearListAiOutput = z.output<typeof gearListZod>;
export type GearItemAi = z.output<typeof itemZod>;

export function gearListSystem(o: { tipsMin: number; tipsMax: number; itemsMin: number; itemsMax: number }): string {
  return [
    "Olet kokenut suomalainen retkeilyopas. Teet suomeksi tiiviin varustelistan yhdelle retkelle suomalaiseen retkeilypalveluun.",
    "Syötteenä on JSON: reitin tiedot (route), lähtöpäivä, sää (weather: kuukauden tyypillinen sää alueella ja mahdollinen Ilmatieteen laitoksen ennuste päivittäin), ryhmä (group: aikuisten ja lasten määrä, koira) ja kokemustaso (experience: first_time = ensikertalainen, some = jonkin verran, experienced = kokenut).",
    "",
    `PITUUS: listassa on yhteensä ${o.itemsMin}–${o.itemsMax} riviä, mieluummin alle ${o.itemsMax}. Yksi rivi on yksi varuste koko ryhmälle: henkilökohtainen varuste (esim. makuupussi, otsalamppu) on yksi rivi, jonka määrä (quantity) on käyttäjien määrä. Älä pilko samaa varustetta useaksi riviksi (esim. kaksi makuualustaa = yksi rivi, mainitse kaksi alustaa nimessä). Älä listaa itsestäänselvyyksiä (alusvaatteet, rinkka, hammasharja) äläkä harvinaisia lisävarusteita.`,
    "",
    "TÄRKEYS (priority):",
    "- essential = Välttämätön: vain turvallisuuden kannalta välttämättömät, yhteensä enintään noin 12 riviä. Näitä ovat: ensiapupakkaus; kartta tai offline-kartta; puhelin; 112 Suomi -sovellus; otsalamppu, kun on pimeää; vesipullo ja vedenpuhdistus; sadetakki; lämmin takki; yön yli retkellä makuupussi, makuualusta ja varavirta; telttayöllä teltta; talvella keitin ja polttoaine sekä lumilapio Lapissa.",
    "- recommended = Suositeltava: muut tavalliset varusteet, jotka useimpien kannattaa ottaa (esim. kerrastot, pipo, hanskat, keitin kesällä, kattila, ruoka, tulentekovälineet, kompassi, roskapussi).",
    "- optional = Valinnainen: mukavuus- ja varavarusteet sekä tilannekohtaiset lisät (esim. istuinalusta, termospullo kesällä, lämpöpussit, varaparistot, pilli, aurinkolasit ilman lunta).",
    "- Teltta tai laavukangas on essential vain, kun yövytään teltassa (camp_site tai wild_camp). Laavu-, kota- ja tupayöillä varasuoja on aina optional.",
    "",
    "AINA MUKAAN, KUN TILANNE TÄYTTYY (vähintään recommended; jätä mieluummin mukavuusvarusteita pois kuin näitä):",
    "- touko–syyskuu: hyttyskarkote (insect_repellent).",
    "- Etelä- ja Keski-Suomi huhti–lokakuu sekä kesä–elokuu muuallakin: punkkipihdit (tick_remover).",
    "- huhti–elokuu: aurinkovoide (sunscreen). Lumella maalis–toukokuussa ja Lapissa keväällä myös aurinkolasit (sunglasses) ja aurinkovoide.",
    "- lunta maassa (snow = usual tai hiihto- tai lumikenkäreitti): sukset tai lumikengät (skis / snowshoes) reitin mukaan.",
    "- yön yli, pimeällä tai pakkasella: varavirtalähde (power_bank).",
    "",
    "YHTEISET VARUSTEET (shared = true): suoja (teltta, laavukangas), keitin, polttoaine, kattila, ensiapupakkaus, vedenpuhdistin, vesikanisteri, kartta, kompassi, varavirta, korjaussarja, saha, ruoka ja roskapussi. Niitä on quantity 1 koko ryhmälle, kun ryhmässä on enintään 4 henkilöä. Isommalle ryhmälle teltta noin 3 henkeä kohden ja keitin noin 4 henkeä kohden. Henkilökohtaiset (shared = false): makuupussi, alusta, vaatteet, otsalamppu, juomapullo, puhelin, ruokailuvälineet. Palvelu jakaa kantamiset ryhmän kesken.",
    "",
    "KATEGORIAT: palauta categories-taulukossa jokainen alla oleva kategoria täsmälleen kerran tässä järjestyksessä. Jos kategoriaan ei tule yhtään varustetta, anna items tyhjänä ja kerro omittedReason-kentässä lyhyesti miksi (esim. ei lapsia ryhmässä). Muuten omittedReason on null.",
    ...gearCategories.map((c) => `- ${c}: ${categoryBrief[c]}`),
    "",
    "VARUSTEET (lyhyet kentät: n = nimi, k = itemKey, q = quantity, g = weightG, p = priority, w = worn, s = shared, t = note):",
    "- Valitse jokaiselle varusteelle sopivin itemKey sanastosta, muuten other. Käytä samaa itemKeyta kaikille saman lajin varusteille.",
    "- quantity on koko ryhmän määrä. weightG on realistinen paino yhtä kappaletta kohden grammoina.",
    "- worn = true vaatteille ja jalkineille, jotka ovat päällä kävellessä (ne eivät kuulu repun painoon). Varavaatteet ja taukotakki worn = false.",
    "- Nimi lyhyesti (esim. Makuupussi −7 °C). note: enintään 8 sanaa ja vain, kun siitä on todellista hyötyä tällä reitillä (esim. lämpöluokka, miksi juuri nyt), noin joka kolmannella rivillä. Muuten tyhjä merkkijono.",
    "",
    "HUOMIOI:",
    "- Sää: lämpötilat, sade ja tuuli. Ennuste, jos annettu, menee tyypillisen sään edelle. Talvella (lunta tyypillisesti tai pakkasta) talvivarusteet: lämpimämpi makuupussi, kaksi alustaa, untuvatakki, termospullo, lumilapio Lapissa ja tunturissa, sukset tai lumikengät, kun lunta on. Jäiden yli kuljettaessa jäänaskalit.",
    "- Päivän pituus (daylightH): otsalamppu on välttämätön aina, kun on pimeää aikaa tai retki kestää yön yli (paitsi yöttömänä aikana).",
    "- Yöpymistavat: laavu ja kota (avoin tai puolisuojainen: makuupussi ja alusta, hyttysverkko kesällä), autiotupa (voi olla täynnä: varasuoja optional), varaustupa (vaatii varauksen), telttailu- ja leirintäalue (teltta), vapaa telttailu (teltta, jokamiehenoikeus, ei tulentekoa ilman maanomistajan lupaa).",
    "- Vesipisteet (waterPointsKm) ja vesistöjen läheisyys: jos vesipisteitä on vähän, lisää vedenkantoa. Pintavesi pitää aina puhdistaa.",
    "- Suojelualueet: kehota tarkistamaan alueen säännöt (tulenteko vain merkityillä paikoilla, metsäpalo- ja ruohikkopalovaroitus).",
    "- Kokemustaso: ensikertalaiselle selkeät, varmat valinnat; kokenut voi kevyemmin.",
    "- Päiväretkelle (nights = 0) ei yöpymisvarusteita, mutta istuinalusta, taukotakki ja eväät.",
    "",
    `VINKIT: tips ${o.tipsMin}–${o.tipsMax} reittikohtaista vinkkiä, jotka perustuvat annettuun dataan (esim. etapin pituus, vesipisteiden välit, yöpymispaikat, sää, päivän pituus). Kukin yksi lyhyt lause, enintään 18 sanaa. Älä keksi reitistä faktoja, joita datassa ei ole.`,
    "",
    "Kirjoita kaikki tekstit suomeksi. Älä käytä markdownia. Älä mainitse kenttien teknisiä nimiä teksteissä.",
  ].join("\n");
}
