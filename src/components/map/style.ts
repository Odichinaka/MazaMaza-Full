import { CITY } from "@/lib/city";

/** Free OpenStreetMap tiles from OpenFreeMap; no key needed. */
export const MAP_STYLE = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
export const MAP_START: [number, number] = [CITY.center.lng, CITY.center.lat];
/** Served from public/, copied there by scripts/copy-public-files.mjs. */
export const MAP_WORKER = "/maplibre/maplibre-gl-worker.mjs";
