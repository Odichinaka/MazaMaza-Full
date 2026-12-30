"use client";

// Drivers who are really online near a place, from the positions their phones share (Realtime Database).
// Someone who closes the app or goes offline drops off the list by themselves.

import { endAt, onValue, orderByChild, query, ref, startAt } from "firebase/database";
import { doc, getDoc } from "firebase/firestore";
import { distanceBetween, geohashQueryBounds } from "geofire-common";
import type { Vehicle } from "../types";
import { firestore, realtimeDb } from "./client";
import { COL, DRIVER_LOCATIONS, type DriverDoc } from "./model";

export interface NearbyDriver {
  uid: string;
  lat: number;
  lng: number;
  /** Straight-line km from the place. */
  km: number;
  vehicle: Vehicle;
}

/** Phones share a position every few seconds while someone is online; older than this and they've probably gone. */
const GONE_MS = 3 * 60_000;
/** What each driver drives. It rarely changes, so one read each per visit. */
const vehicles = new Map<string, Promise<Vehicle | null>>();

function vehicleOf(uid: string) {
  let v = vehicles.get(uid);
  if (!v) {
    v = getDoc(doc(firestore(), COL.drivers, uid))
      .then((d) => {
        const driver = d.data() as DriverDoc | undefined;
        return driver?.status === "approved" ? driver.vehicle : null;
      })
      .catch(() => {
        vehicles.delete(uid);
        return null;
      });
    vehicles.set(uid, v);
  }
  return v;
}

export function watchNearby(center: { lat: number; lng: number }, km: number, me: string, onChange: (d: NearbyDriver[]) => void): () => void {
  type Pos = { lat: number; lng: number; at: number };
  const parts = new Map<number, Record<string, Pos>>();
  const at: [number, number] = [center.lat, center.lng];
  let stopped = false;
  let run = 0;

  const report = async () => {
    const mine = ++run;
    const all = Object.entries(Object.assign({}, ...parts.values()) as Record<string, Pos>)
      .filter(([uid, p]) => uid !== me && Date.now() - p.at < GONE_MS)
      .map(([uid, p]) => ({ uid, lat: p.lat, lng: p.lng, km: distanceBetween([p.lat, p.lng], at) }))
      .filter((d) => d.km <= km);
    const kinds = await Promise.all(all.map((d) => vehicleOf(d.uid)));
    if (stopped || mine !== run) return;
    onChange(all.flatMap((d, i) => (kinds[i] ? [{ ...d, vehicle: kinds[i] }] : [])).sort((a, b) => a.km - b.km));
  };

  const bounds = geohashQueryBounds(at, km * 1000);
  const stops = bounds.map(([from, to], i) =>
    onValue(
      query(ref(realtimeDb(), DRIVER_LOCATIONS), orderByChild("g"), startAt(from), endAt(to)),
      (snap) => {
        parts.set(i, (snap.val() as Record<string, Pos> | null) ?? {});
        if (parts.size === bounds.length) void report();
      },
      (err) => {
        console.warn("Couldn't look for drivers nearby:", err.message);
        parts.set(i, {});
        if (parts.size === bounds.length) void report();
      },
    ),
  );
  // Drivers who went quiet leave the list even if nothing else changes.
  const timer = window.setInterval(() => parts.size === bounds.length && void report(), 60_000);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    stops.forEach((s) => s());
  };
}
