import { z } from "zod";

import { placeCategories } from "@/config/place-types";

/** Rows of the /kartta "Tällä alueella" list (public.places_in_view). */
export const areaPlacesSchema = z.object({
  total: z.number(),
  items: z.array(
    z.object({
      id: z.string(),
      category: z.enum(placeCategories),
      name: z.string().nullable(),
      municipality: z.string().nullable(),
      distance_m: z.number(),
      lon: z.number(),
      lat: z.number(),
    }),
  ),
});
export type AreaPlaces = z.infer<typeof areaPlacesSchema>;
export type AreaPlace = AreaPlaces["items"][number];

/** The /kartta place card (public.place_card). */
export const placeCardSchema = z.object({
  id: z.string(),
  category: z.enum(placeCategories),
  name: z.string().nullable(),
  municipality: z.string().nullable(),
  source: z.string(),
  lon: z.number(),
  lat: z.number(),
  parking_m: z.number().nullable(),
  route: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
});
export type PlaceCard = z.infer<typeof placeCardSchema>;
