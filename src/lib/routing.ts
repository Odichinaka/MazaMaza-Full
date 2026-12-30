"use client";

// Road routes between places: real distance, empty-road time and the line to draw on the map.
// They come from the app's own /api/route, which works them out from the area's roads (lib/server/roads), and are
// cached on this device.
// Until a route arrives, a straight-line estimate stands in, so prices and times never wait on the network.

import { useEffect, useSyncExternalStore } from "react";
import { cityShare, type RouteSize } from "./pricing";

/** Anything with an id and a position: a place, or a pin on the map. */
export interface Stop {
  id: string;
  lat: number;
  lng: number;
}

export interface Route extends RouteSize {
  /** [lng, lat] points along the road. */
  path: [number, number][];
  /** False while it's still the straight-line estimate. */
  road: boolean;
  /** No road we know of joins the two (an island or creek town), so the straight-line estimate is all there is. */
  noRoad?: boolean;
  /** How far, in km, each end is from the nearest road, when that's a real distance: over water, or on foot. */
  gap?: { from?: number; to?: number };
}

/** Pins are rarely right on a road. Past this many metres, the last stretch isn't by any road we know. */
const GAP_M = 500;

const STORAGE_KEY = "maza-routes-v2";

let cache: Record<string, Route> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const pending = new Set<string>();

const keyOf = (a: Stop, b: Stop) => `${a.id}>${b.id}`;

/**
 * A moving driver as somewhere to route from. Positions are rounded (0.001° is about 110 m), so a new route is only
 * fetched each time they've moved that far. These routes are kept in memory, not on the device.
 */
export const liveStop = (p: { lat: number; lng: number }, step = 0.001): Stop => {
  const lat = Math.round(p.lat / step) * step;
  const lng = Math.round(p.lng / step) * step;
  return { id: `${LIVE}${lat.toFixed(4)},${lng.toFixed(4)}`, lat, lng };
};
const LIVE = "live:";
const isLive = (key: string) => key.startsWith(LIVE);
const MAX_LIVE = 60;
/** The last road route found towards each stop from a moving driver, used while the next one is on its way. */
const lastLive = new Map<string, { from: Stop; route: Route }>();
const round1 = (n: number) => Math.round(n * 10) / 10;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, Route>;
  } catch {
    cache = {};
  }
  return cache;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(Object.entries(cache ?? {}).filter(([k, r]) => !isLive(k) && !r.noRoad))));
  } catch {}
}

export function straightKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** City roads wind about a third longer than a straight line; empty-road speed averages about 45 km/h. */
function estimate(a: Stop, b: Stop): Route {
  const km = round1(straightKm(a, b) * 1.35);
  const path: Route["path"] = [[a.lng, a.lat], [b.lng, b.lat]];
  return { km, freeFlowMin: (km / 45) * 60, path, road: false, city: cityShare(path) };
}

/** The best route known right now. Safe to call anywhere, including outside React. */
export function knownRoute(a: Stop, b: Stop): Route {
  if (typeof window === "undefined") return estimate(a, b);
  const c = load();
  const hit = c[keyOf(a, b)];
  if (hit) return hit;
  const back = c[keyOf(b, a)];
  if (back) return { ...back, path: [...back.path].reverse(), gap: back.gap && { from: back.gap.to, to: back.gap.from } };
  const near = isLive(a.id) ? lastLive.get(b.id) : undefined;
  return near && straightKm(near.from, a) < 0.6 ? near.route : estimate(a, b);
}

/** Keeps at most about 400 points so a few hundred routes fit comfortably in local storage. */
function thin(points: [number, number][]): [number, number][] {
  const step = Math.max(1, Math.ceil(points.length / 400));
  const kept = points.filter((_, i) => i % step === 0);
  if (kept[kept.length - 1] !== points[points.length - 1]) kept.push(points[points.length - 1]);
  return kept.map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]);
}

/** Fetches the road route once and tells every map and price on screen when it lands. */
export function requestRoute(a: Stop, b: Stop) {
  if (typeof window === "undefined" || a.id === b.id) return;
  const key = keyOf(a, b);
  const c = load();
  if (c[key] || c[keyOf(b, a)] || pending.has(key)) return;
  pending.add(key);
  fetch(`/api/route?from=${a.lng},${a.lat}&to=${b.lng},${b.lat}`)
    // 404 is an answer too: there's no road between them.
    .then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(String(r.status)))))
    .then((r: { km: number; freeFlowMin: number; path: [number, number][]; offRoad?: [number, number] } | null) => {
      if (r && !r.path?.length) return;
      const all = load();
      if (r) {
        const [from, to] = (r.offRoad ?? [0, 0]).map((m) => (m > GAP_M ? round1(m / 1000) : undefined));
        const path = thin(r.path);
        all[key] = { km: round1(r.km), freeFlowMin: r.freeFlowMin, path, road: true, city: cityShare(path), ...((from || to) && { gap: { from, to } }) };
      } else all[key] = { ...estimate(a, b), noRoad: true };
      if (isLive(key)) {
        lastLive.set(b.id, { from: a, route: all[key] });
        Object.keys(all).filter(isLive).slice(0, -MAX_LIVE).forEach((k) => delete all[k]);
      } else save();
      version++;
      listeners.forEach((l) => l());
    })
    .catch(() => {})
    .finally(() => pending.delete(key));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The route between two places, upgraded from the estimate to the real road as soon as it's fetched. */
export function useRoute(a?: Stop, b?: Stop): Route | null {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
  const from = a ? `${a.id}|${a.lat}|${a.lng}` : "";
  const to = b ? `${b.id}|${b.lat}|${b.lng}` : "";
  useEffect(() => {
    if (!from || !to) return;
    const [ia, la, ga] = from.split("|");
    const [ib, lb, gb] = to.split("|");
    requestRoute({ id: ia, lat: +la, lng: +ga }, { id: ib, lat: +lb, lng: +gb });
  }, [from, to]);
  return a && b && a.id !== b.id ? knownRoute(a, b) : null;
}
