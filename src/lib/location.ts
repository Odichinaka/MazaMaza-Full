"use client";

// The device's own position: followed live once the person allows it, shown as the blue dot on every map,
// and used for "use my location" pickups. Browsers only share location on secure pages (https or localhost),
// so opening the dev server from a phone over plain http won't work; use `npm run dev:phone`.

import { useSyncExternalStore } from "react";
import { CITY, inServiceArea } from "./city";
import { mapXY } from "./data/places";
import { straightKm } from "./routing";
import type { Place } from "./types";

export type LocationStatus = "idle" | "locating" | "on" | "denied" | "unavailable" | "insecure";

export interface Fix {
  lat: number;
  lng: number;
  /** Metres. */
  accuracy: number;
  at: number;
}

interface LocationState {
  status: LocationStatus;
  fix: Fix | null;
}

const IDLE: LocationState = { status: "idle", fix: null };
let state: LocationState = IDLE;
let watchId: number | null = null;
const listeners = new Set<() => void>();

function emit(patch: Partial<LocationState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/**
 * Stamped with the time it reached us: we only take readings under 10 seconds old, and some browsers give the time you
 * last moved instead, which would make someone standing still look out of date.
 */
const gotPosition = (p: GeolocationPosition) =>
  emit({ status: "on", fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() } });

/** Starts following the device's position. Asks the browser the first time; safe to call again. */
export function startWatching() {
  if (typeof window === "undefined" || watchId !== null) return;
  if (!window.isSecureContext) return emit({ status: "insecure" });
  if (!navigator.geolocation) return emit({ status: "unavailable" });
  emit({ status: state.fix ? "on" : "locating" });
  watchId = navigator.geolocation.watchPosition(
    gotPosition,
    (e) => {
      // A gap in the signal isn't the end of it: once we've had a position, keep following.
      if (e.code !== e.PERMISSION_DENIED && state.fix) return;
      emit({ status: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable" });
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
    },
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
  );
}

/**
 * Takes a fresh reading by following again from the start. Many devices only report when they move (and a one-off
 * request waits for that too), so without this someone parked and waiting would look as if they'd gone. Also tries again
 * after the phone couldn't find itself (indoors, say).
 */
export function checkPosition() {
  if (watchId === null && state.status !== "unavailable") return;
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  startWatching();
}

/** On later visits, picks up following again if the browser already allows it, without asking. */
export function resumeIfAllowed() {
  if (typeof navigator === "undefined" || !navigator.permissions) return;
  navigator.permissions
    .query({ name: "geolocation" })
    .then((r) => {
      if (r.state === "granted") startWatching();
    })
    .catch(() => {});
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Calls back with the position we have, then each new one, outside React. Returns a function that stops it. */
export function onFix(cb: (f: Fix) => void) {
  let last: Fix | null = null;
  const l = () => {
    if (state.fix && state.fix !== last) {
      last = state.fix;
      cb(state.fix);
    }
  };
  listeners.add(l);
  l();
  return () => void listeners.delete(l);
}

/** Like onFix, but at most once every `ms`. It always ends on the latest position, so someone who stops isn't left shown where they were. */
export function onFixEvery(ms: number, cb: (f: Fix) => void) {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    timer = undefined;
    last = Date.now();
    if (state.fix) cb(state.fix);
  };
  const stop = onFix(() => {
    if (timer) return;
    const wait = last + ms - Date.now();
    if (wait <= 0) send();
    else timer = setTimeout(send, wait);
  });
  return () => {
    stop();
    clearTimeout(timer);
  };
}

/** Live position and whether location is on, for components. */
export function useMyLocation() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => IDLE,
  );
}

/** This phone's latest position, if it has shared one. */
export const lastFix = () => state.fix;

/**
 * A fresh position. The first one a phone gives is often rough (the nearest mast, sometimes kilometres off) and sharpens
 * over the next few seconds, so pass `within` (metres) to wait for that. When time runs out you get the best so far.
 */
export function currentFix({ timeoutMs = 15_000, within = Infinity }: { timeoutMs?: number; within?: number } = {}): Promise<Fix> {
  startWatching();
  return new Promise((resolve, reject) => {
    let best: Fix | null = null;
    const look = () => {
      if (state.fix && Date.now() - state.fix.at < 30_000 && (!best || state.fix.accuracy <= best.accuracy)) best = state.fix;
      return best && best.accuracy <= within ? best : null;
    };
    const sharp = look();
    if (sharp) return resolve(sharp);
    const done = () => {
      listeners.delete(check);
      clearTimeout(timer);
    };
    const check = () => {
      const f = look();
      if (f) {
        done();
        resolve(f);
      } else if (state.status !== "locating" && state.status !== "on") {
        done();
        reject(new Error(state.status));
      }
    };
    const timer = setTimeout(() => {
      done();
      if (best) resolve(best);
      else reject(new Error("timeout"));
    }, timeoutMs);
    listeners.add(check);
    check();
  });
}

/** Why location isn't available, in words for a toast. */
export const locationProblem = (reason: string) =>
  reason === "outside"
    ? `Maza-Maza covers ${CITY.state} for now, and you're outside it. Choose a pickup in ${CITY.state} instead.`
    : reason === "rough"
    ? "Your phone only shared a rough area, not your exact spot. Turn on Precise Location for your browser, or search for your pickup."
    : reason === "insecure"
    ? "Your browser only shares location on secure (https) pages. Search for your pickup instead."
    : reason === "denied"
      ? "Location is blocked for Maza-Maza. Allow it in your browser settings, or search for your pickup."
      : "We couldn't get your location. Search for your pickup instead.";

/** Positions this close (metres) are used straight away; the vaguest one we'd send a driver to. */
export const SHARP_M = 60;
export const USABLE_M = 250;

/**
 * Your exact position as a pickup place. Fails with "outside" beyond the state, "rough" when the phone only knows
 * roughly where it is, or the reason location isn't available.
 */
export async function pickupHere(): Promise<Place> {
  const f = await currentFix({ timeoutMs: 12_000, within: SHARP_M });
  if (f.accuracy > USABLE_M) throw new Error("rough");
  if (!inServiceArea(f)) throw new Error("outside");
  return placeFromFix(f);
}

/** Turns this phone's position into a pickup place. */
export const placeFromFix = (f: Fix) => placeAt("gps", f, "Your location");

/**
 * A spot someone chose on the map, as a place. Unlike a "gps" place, it stays put when they move. When they were looking
 * for somewhere we only know roughly (`about`), it keeps that name, unless they went somewhere else altogether.
 */
export const placeFromPin = (p: { lat: number; lng: number }, about?: Place) => placeAt("pin", p, "Pin on the map", about && straightKm(p, about) < ABOUT_KM ? about : undefined);

/** Give up on a name after this long: the spot itself is what matters. */
const NAME_MS = 5_000;
/** About nine in ten of our rough positions are within 3 km of the real spot. Further than this (km), they chose somewhere else. */
const ABOUT_KM = 4;
/** A street or building further off than this (km) isn't where the spot is. */
const NAME_KM = 0.3;

async function placeAt(kind: "gps" | "pin", { lat, lng }: { lat: number; lng: number }, unnamed: string, about?: Place): Promise<Place> {
  const [street, here] = await Promise.all([streetAt(lat, lng), nearestTown(lat, lng)]);
  const town = here.near && (here.km ?? 99) < 4 ? here.near : undefined;
  const near = !street.name && kind === "pin" && here.near;
  return {
    id: `${kind}-${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`,
    name: about?.name ?? street.name ?? (near ? `Near ${near}` : unnamed),
    area: about ? [...new Set([street.name, about.area])].filter(Boolean).join(", ") : street.area ?? ([...new Set([near ? undefined : town, here.local])].filter(Boolean).join(", ") || CITY.state),
    lat,
    lng,
    ...mapXY(lat, lng),
  };
}

/** The street or building at a spot, from OpenStreetMap (Photon, free). */
async function streetAt(lat: number, lng: number): Promise<{ name?: string; area?: string }> {
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}&lang=en`, { signal: AbortSignal.timeout(NAME_MS) });
    const j = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }[] };
    const found = j.features?.[0];
    if (!found) return {};
    const p = found.properties;
    const [x, y] = found.geometry.coordinates;
    const area = p.district ?? p.locality;
    if (straightKm({ lat, lng }, { lat: y, lng: x }) > NAME_KM) return { area };
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    return { name: (p.type === "street" || p.type === "house" ? street || p.name : p.name || street) || undefined, area };
  } catch {
    return {};
  }
}

/** The nearest town or village and the local government, from our own list of places. */
async function nearestTown(lat: number, lng: number): Promise<{ near?: string; km?: number; local?: string }> {
  try {
    const res = await fetch(`/api/places?at=${lat.toFixed(5)},${lng.toFixed(5)}`, { signal: AbortSignal.timeout(NAME_MS) });
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}
