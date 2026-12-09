/**
 * Writes web versions of the site photos (config/photos.ts): EXIF-rotated,
 * cropped per variant, resized, AVIF + WebP, with all metadata (EXIF, GPS,
 * camera) removed. Originals in kuvat/ are git-ignored.
 *
 *   npx tsx scripts/images/optimize.ts [slug…]   (no slugs = all photos)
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
  const only = process.argv.slice(2);
  for (const [slug, photo] of Object.entries(photos) as [string, Photo][]) {
    if (only.length && !only.includes(slug)) continue;
    // rotate() applies the EXIF orientation; output has no metadata unless withMetadata() is called.
    let upright = await sharp(path.join(SRC_DIR, photo.source)).rotate().toBuffer({ resolveWithObject: true });
    if (photo.straighten) upright = await straighten(upright.data, upright.info.width, upright.info.height, photo.straighten);
    const { width: W, height: H } = upright.info;
    for (const [variant, v] of Object.entries(photo.variants)) {
      const [r0, r1] = v.region ?? [0, 1];
      const bandTop = Math.round(r0 * H);
      const bandH = Math.round(r1 * H) - bandTop;
      let cw = W;
      let ch = Math.round(W / v.aspect);
      if (ch > bandH) {
        ch = bandH;
        cw = Math.round(bandH * v.aspect);
      }
      const top = Math.min(Math.max(bandTop, Math.round(v.focusY * H - ch / 2)), bandTop + bandH - ch);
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

/** Rotates by `deg` and keeps the largest centred rectangle of the same shape with no empty corners. */
async function straighten(data: Buffer, W: number, H: number, deg: number) {
  const a = (Math.abs(deg) * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const scale = Math.min(W / (W * c + H * s), H / (W * s + H * c));
  const rotated = await sharp(data).rotate(deg).toBuffer({ resolveWithObject: true });
  const w = Math.floor(W * scale);
  const h = Math.floor(H * scale);
  const left = Math.ceil((rotated.info.width - w) / 2);
  const top = Math.ceil((rotated.info.height - h) / 2);
  return sharp(rotated.data).extract({ left, top, width: w, height: h }).toBuffer({ resolveWithObject: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
