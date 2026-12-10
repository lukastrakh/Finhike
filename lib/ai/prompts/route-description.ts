/**
 * Route description from the route's own data (SPEC "Reittikuvaus", tier
 * fast). The model may only use the facts it is given.
 */
import { z } from "zod";

import type { JsonSchema } from "@/lib/ai/types";

export const routeDescriptionVersion = 3;

export const routeDescriptionSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["description"],
  properties: { description: { type: "string" } },
};

export const routeDescriptionZod = z.object({ description: z.string().trim().min(1) });

export function routeDescriptionSystem(minWords: number, maxWords: number): string {
  return [
    "Kirjoitat suomeksi lyhyen kuvauksen retkeilyreitistä suomalaiseen retkeilypalveluun.",
    `Pituus ${minWords}–${maxWords} sanaa, yksi tai kaksi kappaletta, asiallinen ja selkeä sävy.`,
    "Käytä VAIN annettua JSON-dataa. Älä keksi mitään, mitä datassa ei ole: ei maisemakuvauksia, kasvillisuutta, eläimiä, historiaa, palveluita, kulkuyhteyksiä tai vaarallisuutta, ellei niitä ole datassa.",
    "Älä mainitse pisteitä, prosenttilukuja sellaisenaan tai teknisiä kenttien nimiä. Muuta osuudet sanoiksi (esim. suuri osa, noin puolet).",
    "Kerro pituus, päivät, vaikeus ja reittityyppi, päivien kulku yöpymispaikkoineen, jos ne on annettu, sekä vesistöjen ja suojelualueiden läheisyys, jos data sen kertoo.",
    "Vaikeus (difficulty) ja reittityyppi (shape) ovat datassa samoilla sanoilla kuin sivun merkinnöissä. Käytä juuri näitä sanoja (taivutus ja pieni alkukirjain sallittu), älä synonyymejä: ei esimerkiksi 'vaikea' tai 'meno-paluu'. Tämä koskee myös lähdeaineiston kuvauksesta poimittuja tietoja.",
    "Jos lähdeaineiston kuvaus (sourceDescription) on annettu, voit käyttää sen faktoja, mutta älä kopioi sitä sanasta sanaan.",
    "Jos jokin kenttä on null tai puuttuu, jätä asia kokonaan mainitsematta. Älä koskaan kerro, mitä tietoja ei ole annettu tai määritelty.",
    "Virallisen reitin (kind = official) voi kulkea omaan tahtiin: älä mainitse päivien määrää äläkä vaikeutta.",
    "Älä käytä otsikoita, luetteloita tai markdownia. Älä aloita sanalla 'Tämä'.",
  ].join("\n");
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
