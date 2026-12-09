/**
 * Site photos (the author's own). Originals live in kuvat/ (git-ignored);
 * scripts/images/optimize.ts writes cropped AVIF and WebP copies without
 * metadata to public/kuvat/<slug>-<variant>-<width>.<ext>. Alt texts are in
 * messages (photos.<slug>). To swap a photo: change `source` (and the crop
 * focus), run the script, and update the alt text.
 */
export type PhotoVariant = {
  /** Width / height of the crop. */
  aspect: number;
  /** Vertical centre of the crop, 0 = top, 1 = bottom. */
  focusY: number;
  /**
   * Optional vertical band the crop must stay inside, as [top, bottom]
   * fractions of the height. A crop taller than the band is narrowed instead.
   */
  region?: [number, number];
  widths: number[];
};

export type Photo = {
  source: string;
  /** AVIF quality override (default in scripts/images/optimize.ts). */
  avifQuality?: number;
  /**
   * Straightens a tilted horizon: degrees to rotate, positive = clockwise.
   * The largest same-shaped rectangle without empty corners is kept.
   */
  straighten?: number;
  variants: Record<string, PhotoVariant>;
};

export const photos = {
  // Hero: autumn lake with a fell reflected in it.
  "ruska-jarvi": {
    source: "IMG_2539.jpeg",
    // Lower quality: it sits under a dark gradient and is the LCP image.
    avifQuality: 42,
    variants: {
      wide: { aspect: 16 / 9, focusY: 0.47, widths: [1280, 1920, 2560] },
      tall: { aspect: 4 / 5, focusY: 0.5, widths: [640, 768, 960, 1280] },
    },
  },
  // Home, between sections: path through autumn colours on a fell.
  "tunturipolku-ruska": {
    source: "IMG_2649.jpeg",
    variants: {
      wide: { aspect: 21 / 9, focusY: 0.52, widths: [1280, 1920, 2560] },
      tall: { aspect: 4 / 3, focusY: 0.55, widths: [640, 768, 960] },
    },
  },
  // Home, between sections: snowy forest seen from a fell top.
  "talvinen-tunturi": {
    source: "IMG_0996.jpeg",
    // The horizon rises about 4.8° to the right in the original.
    straighten: 4.8,
    variants: {
      wide: { aspect: 21 / 9, focusY: 0.64, widths: [1280, 1920, 2560] },
      tall: { aspect: 4 / 3, focusY: 0.66, widths: [640, 768, 960] },
    },
  },
  // /suunnittele banner: fjord mountains with some sky (portrait original, 3024 × 4032).
  // sharp cannot decode HEIC (HEVC): converted losslessly first with
  //   sips -s format png kuvat/IMG_2120.HEIC --out kuvat/IMG_2120.png
  // The banner is 440 px tall on desktop and 300 px on phones; object-cover crops the rest.
  "vuoret-vuono": {
    source: "IMG_2120.png",
    variants: {
      wide: { aspect: 3, focusY: 0.49, widths: [1280, 1920, 2560] },
      tall: { aspect: 1.25, focusY: 0.52, widths: [640, 768, 960] },
    },
  },
  // Guide: first night in the forest.
  "retkeilija-pitkospuilla": {
    source: "IMG_7174.jpeg",
    variants: { guide: { aspect: 3 / 2, focusY: 0.55, widths: [640, 1024] } },
  },
  // Guide: everyman's rights.
  "kivikkoinen-tunturi": {
    source: "IMG_2628.jpeg",
    variants: { guide: { aspect: 3 / 2, focusY: 0.6, widths: [640, 1024] } },
  },
  // Guide hero: flames and burning logs only (the salmon plank above is cropped out).
  "nuotio-liekit": {
    source: "IMG_0411.JPG",
    variants: {
      wide: { aspect: 32 / 9, focusY: 0.8, region: [0.6, 1], widths: [1280, 1920, 2560] },
      tall: { aspect: 1.15, focusY: 0.8, region: [0.56, 1], widths: [640, 768, 960] },
    },
  },
  // Guide, fire section: the whole photo, salmon on a plank over the fire.
  "loimulohi-nuotio": {
    source: "IMG_0411.JPG",
    variants: { guide: { aspect: 3 / 4, focusY: 0.5, widths: [640, 1024] } },
  },
  // Guide: fire and cooking (not used at the moment).
  "retkikeitin-pannukakku": {
    source: "IMG_2166.JPG",
    variants: { guide: { aspect: 3 / 2, focusY: 0.6, widths: [640, 1024] } },
  },
  // Guide: safety (short winter days).
  "tykkylumi-auringonlasku": {
    source: "IMG_1004.jpeg",
    variants: { guide: { aspect: 3 / 2, focusY: 0.42, widths: [640, 1024] } },
  },
} satisfies Record<string, Photo>;

export type PhotoSlug = keyof typeof photos;
export const photoFormats = ["avif", "webp"] as const;

export function photoSrc(slug: string, variant: string, width: number, format: string): string {
  return `/kuvat/${slug}-${variant}-${width}.${format}`;
}

/** Photo shown with each /opas section (sections without one have no photo yet). */
export const guidePhotos: Partial<Record<string, PhotoSlug>> = {
  "ensimmainen-yo": "retkeilija-pitkospuilla",
  jokamiehenoikeudet: "kivikkoinen-tunturi",
  tulenteko: "loimulohi-nuotio",
  turvallisuus: "tykkylumi-auringonlasku",
};
