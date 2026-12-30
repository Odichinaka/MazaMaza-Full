"use client";

import { mapXY, place } from "@/lib/data/places";
import { tripTimes } from "@/lib/eta";
import { firstName, relativeTime } from "@/lib/format";
import { knownRoute, liveStop, useRoute } from "@/lib/routing";
import { useTripSpot } from "@/lib/spots";
import type { Trip } from "@/lib/types";

/** After this long without a new position, say when we last saw the driver. */
const QUIET_MS = 90_000;
/** And after this long, stop drawing them. */
const LOST_MS = 10 * 60_000;

/** A trip as it's happening: the vehicle on the map, the time left, and anything the reader should know about both. */
export function useTracking(trip: Trip, now: number) {
  const a = place(trip.pickupId);
  const b = place(trip.dropId);
  const route = useRoute(a, b);
  const latest = useTripSpot(trip);
  const spot = latest && now - latest.at < LOST_MS ? latest : null;
  const moving = trip.stage === "to_pickup" || trip.stage === "on_trip";
  // Keeps the driver's own road route coming as they move; tripTimes reads it.
  useRoute(spot && moving ? liveStop(spot) : undefined, trip.stage === "on_trip" ? b : a);

  const whole = route ?? knownRoute(a, b);
  const times = tripTimes(trip, whole, now, spot);
  const vehicle = spot ? { lat: spot.lat, lng: spot.lng, ...mapXY(spot.lat, spot.lng) } : undefined;

  const name = firstName(trip.driver.name);
  const note =
    !moving
      ? null
      : !spot
        ? trip.driverSource === "me"
          ? "Turn on location so your customer can follow you and the times are right."
          : `We can't see ${name}'s position right now, so this time is an estimate.`
        : now - spot.at > QUIET_MS && trip.driverSource !== "me"
          ? `${name}'s position was last updated ${relativeTime(spot.at, now)}.`
          : null;
  return { a, b, km: whole.km, times, vehicle, note };
}
