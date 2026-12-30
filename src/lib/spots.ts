"use client";

// Where drivers really are: the latest position each driver's phone has shared, by driver id. Filled by
// lib/firebase/sync.ts for the trips you're on, and by the tracking link for people following along.

import { useSyncExternalStore } from "react";
import { lastFix, useMyLocation } from "./location";
import type { Trip } from "./types";

export interface Spot {
  lat: number;
  lng: number;
  at: number;
}

const spots = new Map<string, Spot>();
const listeners = new Set<() => void>();

export function setSpot(driverId: string, spot: Spot | null) {
  if (spot) spots.set(driverId, spot);
  else if (!spots.delete(driverId)) return;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The trip's driver's latest position, outside React. When you're the driver, that's this phone. */
export const tripSpot = (t: Trip): Spot | null => (t.driverSource === "me" ? lastFix() : (spots.get(t.driver.id) ?? null));

/** The same, live, for components. */
export function useTripSpot(t: Trip): Spot | null {
  const theirs = useSyncExternalStore(
    subscribe,
    () => spots.get(t.driver.id) ?? null,
    () => null,
  );
  const mine = useMyLocation().fix;
  return t.driverSource === "me" ? mine : theirs;
}
