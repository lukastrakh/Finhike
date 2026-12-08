import { preload } from "react-dom";

import { photoFormats, photos, photoSrc, type PhotoSlug } from "@/config/photos";

type Source = {
  variant: string;
  /** Media query for this crop; the last source should have none. */
  media?: string;
};

/**
 * One of the site's own photos (config/photos.ts) as a <picture> with AVIF
 * and WebP srcsets. Several sources give art direction (e.g. a tall crop on
 * phones, a wide one on desktop). Lazy unless `priority` (the hero only).
 */
export function Photo({
  slug,
  sources,
  sizes,
  alt,
  priority = false,
  className,
  imgClassName,
}: {
  slug: PhotoSlug;
  sources: Source[];
  sizes: string;
  alt: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}) {
  const photo = photos[slug];
  const variantOf = (name: string) => {
    const v = (photo.variants as Record<string, { aspect: number; widths: number[] }>)[name];
    if (!v) throw new Error(`Photo ${slug} has no variant ${name}`);
    return v;
  };
  const srcSet = (variant: string, format: string) =>
    variantOf(variant)
      .widths.map((w) => `${photoSrc(slug, variant, w, format)} ${w}w`)
      .join(", ");
  if (priority) {
    // Preload the AVIF crop for each media range so the hero starts loading before the CSS.
    sources.forEach((s, i) => {
      const media = s.media ?? (i > 0 ? sources.slice(0, i).map((p) => `not all and ${p.media}`).join(", ") : undefined);
      preload(photoSrc(slug, s.variant, variantOf(s.variant).widths[0], "avif"), {
        as: "image",
        type: "image/avif",
        imageSrcSet: srcSet(s.variant, "avif"),
        imageSizes: sizes,
        media,
        fetchPriority: "high",
      });
    });
  }
  const fallback = sources[sources.length - 1].variant;
  const fv = variantOf(fallback);
  const fallbackWidth = fv.widths[fv.widths.length - 1];

  return (
    <picture className={className}>
      {sources.flatMap((s) =>
        photoFormats.map((format) => (
          <source key={`${s.variant}-${format}`} media={s.media} type={`image/${format}`} srcSet={srcSet(s.variant, format)} sizes={sizes} />
        )),
      )}
      <img
        src={photoSrc(slug, fallback, fallbackWidth, "webp")}
        alt={alt}
        width={fallbackWidth}
        height={Math.round(fallbackWidth / fv.aspect)}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding={priority ? undefined : "async"}
        className={imgClassName}
      />
    </picture>
  );
}
