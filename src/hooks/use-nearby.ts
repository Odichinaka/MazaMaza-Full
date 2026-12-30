"use client";

import { useEffect, useState } from "react";
import { MATCH_KM } from "@/lib/config";
import type { NearbyDriver } from "@/lib/firebase/nearby";
import type { MapPoint } from "@/lib/geo";
import { mapXY } from "@/lib/data/places";
import { legMinutes, vehicleFor } from "@/lib/pricing";
import { classOf } from "@/lib/ride-classes";
import { liveStop, useRoute } from "@/lib/routing";
import { useStore } from "@/lib/store";
import type { Mode, Place, RideClass } from "@/lib/types";

export interface Nearby {
  /** False until we know who's online. */
  ready: boolean;
  drivers: MapPoint[];
  /** Minutes until the nearest one could be at the pickup. Null when nobody's near. */
  minutes: number | null;
}

/**
 * Drivers (or dispatch riders, for a delivery) who are online near a pickup right now, and how far the nearest is.
 * Give the class of car being booked to count only drivers who'd see that offer: each one gets offers for their own class.
 */
export function useNearby(p: Place, mode: Mode, now: number, rideClass?: RideClass): Nearby {
  const [found, setFound] = useState<{ key: string; list: NearbyDriver[] } | null>(null);
  const me = useStore((s) => s.customer.profile.id);
  const { lat, lng } = p;
  const key = `${lat},${lng}`;

  useEffect(() => {
    let stop: (() => void) | undefined;
    let alive = true;
    import("@/lib/firebase/nearby")
      .then((m) => {
        if (alive) stop = m.watchNearby({ lat, lng }, MATCH_KM, me, (list) => setFound({ key: `${lat},${lng}`, list }));
      })
      .catch(() => {});
    return () => {
      alive = false;
      stop?.();
    };
  }, [lat, lng, me]);

  const list = (found?.key === key ? found.list : []).filter((d) => d.vehicle.type === vehicleFor(mode) && (mode !== "ride" || !rideClass || classOf(d.vehicle) === rideClass));
  const nearest = list[0];
  const drive = useRoute(nearest ? liveStop(nearest) : undefined, p);
  return {
    ready: found?.key === key,
    drivers: list.map((d) => ({ lat: d.lat, lng: d.lng, ...mapXY(d.lat, d.lng) })),
    minutes: nearest && drive ? legMinutes(drive, mode, now) : null,
  };
}
