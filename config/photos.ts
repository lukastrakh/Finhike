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
  widths: number[];
};

export type Photo = {
  source: string;
  /** AVIF quality override (default in scripts/images/optimize.ts). */
  avifQuality?: number;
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
    variants: {
      wide: { aspect: 21 / 9, focusY: 0.64, widths: [1280, 1920, 2560] },
      tall: { aspect: 4 / 3, focusY: 0.66, widths: [640, 768, 960] },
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
  // Guide: fire and cooking.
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
  tulenteko: "retkikeitin-pannukakku",
  turvallisuus: "tykkylumi-auringonlasku",
};
