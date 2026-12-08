// Copies the MapLibre GL worker into public/ (runs on npm install).
// MapLibre 6 loads its worker from a URL relative to its own module, which
// the Next.js bundler does not emit; lib/map/setup.ts points setWorkerUrl()
// at this copy. The version is in the file name so browsers never mix versions.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkgDir = path.join(root, "node_modules", "maplibre-gl");
const { version } = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const outDir = path.join(root, "public", "maplibre");

mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(path.join(outDir, f));
copyFileSync(path.join(pkgDir, "dist", "maplibre-gl-worker.mjs"), path.join(outDir, `maplibre-gl-worker-${version}.mjs`));
console.log(`maplibre-gl worker ${version} → public/maplibre/`);
