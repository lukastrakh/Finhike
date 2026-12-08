import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import fi from "@/messages/fi.json";
import { shareImageSize } from "@/lib/seo/share-image-meta";

export { shareImageAlt, shareImageSize } from "@/lib/seo/share-image-meta";

/** Shared Open Graph / Twitter card: dark hero with the logo, headline and lead. */
export async function renderShareImage() {
  const contours = await readFile(join(process.cwd(), "public/textures/contours.svg"), "utf8");
  const contoursUri = `data:image/svg+xml;base64,${Buffer.from(contours.replace('stroke="#eef1ec"', 'stroke="#eef1ec" stroke-opacity="0.09"')).toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "radial-gradient(ellipse at 50% 0%, #12352b 0%, #0a0f0d 65%)",
          color: "#eef1ec",
          position: "relative",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img only */}
        <img src={contoursUri} alt="" width={1200} height={750} style={{ position: "absolute", top: 0, left: 0 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 28 28">
            <path d="M2 25 L14 3 L26 25 Z" fill="none" stroke="#eef1ec" strokeWidth="2" />
            <path d="M14 13 L19 25 H9 Z" fill="#e8823a" />
          </svg>
          <span style={{ fontSize: 40, fontWeight: 800, letterSpacing: 6 }}>FINHIKE</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.02, textTransform: "uppercase", maxWidth: 980 }}>{fi.home.title}</span>
          <span style={{ marginTop: 28, fontSize: 32, color: "#b3bdb6", maxWidth: 940, lineHeight: 1.35 }}>{fi.home.lead}</span>
        </div>
        <div style={{ display: "flex", height: 8, width: 220, background: "#e8823a" }} />
      </div>
    ),
    shareImageSize,
  );
}
