// Copies the files that browsers load by URL, which the bundler can't follow, from node_modules into public/ so the app
// can serve them. Runs after npm install.
import { copyFileSync, mkdirSync } from "node:fs";

// MapLibre draws maps in a web worker (see setWorkerUrl in src/components/map/real-map.tsx).
mkdirSync("public/maplibre", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre/maplibre-gl-worker.mjs");

// The face detector for the selfie check (see src/lib/face.ts).
mkdirSync("public/face", { recursive: true });
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `public/face/${file}`);
console.log("Copied the map worker and the face detector to public/");
