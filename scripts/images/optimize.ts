/**
 * Writes web versions of the site photos (config/photos.ts): EXIF-rotated,
 * cropped per variant, resized, AVIF + WebP, with all metadata (EXIF, GPS,
 * camera) removed. Originals in kuvat/ are git-ignored.
 *
 *   npx tsx scripts/images/optimize.ts
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { photoSrc, photos, type Photo } from "../../config/photos";

const SRC_DIR = path.join(process.cwd(), "kuvat");
const OUT_DIR = path.join(process.cwd(), "public");
const QUALITY = { avif: 52, webp: 74 } as const;

async function main() {
  await mkdir(path.join(OUT_DIR, "kuvat"), { recursive: true });
  for (const [slug, photo] of Object.entries(photos) as [string, Photo][]) {
    // rotate() applies the EXIF orientation; output has no metadata unless withMetadata() is called.
    const upright = await sharp(path.join(SRC_DIR, photo.source)).rotate().toBuffer({ resolveWithObject: true });
    const { width: W, height: H } = upright.info;
    for (const [variant, v] of Object.entries(photo.variants)) {
      let cw = W;
      let ch = Math.round(W / v.aspect);
      if (ch > H) {
        ch = H;
        cw = Math.round(H * v.aspect);
      }
      const top = Math.min(Math.max(0, Math.round(v.focusY * H - ch / 2)), H - ch);
      const left = Math.round((W - cw) / 2);
      for (const width of v.widths) {
        const base = sharp(upright.data).extract({ left, top, width: cw, height: ch }).resize(Math.min(width, cw));
        await base.clone().avif({ quality: photo.avifQuality ?? QUALITY.avif, effort: 5 }).toFile(path.join(OUT_DIR, photoSrc(slug, variant, width, "avif")));
        await base.clone().webp({ quality: QUALITY.webp }).toFile(path.join(OUT_DIR, photoSrc(slug, variant, width, "webp")));
      }
      console.log(`${slug} ${variant}: ${cw}×${ch} crop, ${v.widths.join("/")} px`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
