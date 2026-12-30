"use client";

// Pages anyone with a link can open, without signing in: a shared trip (/share/<id>) and a live location
// (/live/<id>). Both return undefined while loading and null when the link doesn't exist.

import { useEffect, useState } from "react";
import { registerPlace } from "../data/places";
import { setSpot, type Spot } from "../spots";
import type { LiveShare, Place, Trip } from "../types";
import { decodeLiveShare, type LiveShareDoc } from "./model";

/** A shared trip, refreshed every few seconds through the server (trips aren't public in Firestore). */
export function useSharedTrip(id: string | null) {
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let timer: number | undefined;
    const load = async () => {
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(id)}`, { cache: "no-store" });
        const data = (await res.json()) as { trip: Trip | null; places?: Place[]; spot?: Spot | null };
        data.places?.forEach((p) => p && registerPlace(p));
        // No position this time (no signal): the last one stays, with its age.
        if (data.trip && data.spot) setSpot(data.trip.driver.id, data.spot);
        if (alive) setTrip(data.trip);
        if (!data.trip || data.trip.stage === "completed" || data.trip.stage === "cancelled") return;
      } catch {
        /* offline: try again shortly */
      }
      if (alive) timer = window.setTimeout(load, 5000);
    };
    void load();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [id]);
  return trip;
}

/** A live-location share, straight from Firestore (readable by anyone holding its id). */
export function useLiveShare(id: string | null) {
  const [share, setShare] = useState<LiveShare | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let stop: (() => void) | undefined;
    let alive = true;
    Promise.all([import("firebase/firestore"), import("./client")]).then(([{ doc, onSnapshot }, { firestore }]) => {
      if (!alive) return;
      stop = onSnapshot(
        doc(firestore(), "liveShares", id),
        (snap) => setShare(snap.exists() ? decodeLiveShare(snap.data() as LiveShareDoc) : null),
        () => setShare(null),
      );
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, [id]);
  return share;
}
