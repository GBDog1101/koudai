// MapLibre runs part of its work in a separate "worker" file that Next.js doesn't bundle.
// This copies it into public/ so the browser can load it. Runs before `npm run dev` and `npm run build`.
import { copyFileSync } from "node:fs";

copyFileSync(
  "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs",
  "public/maplibre-gl-worker.mjs",
);
