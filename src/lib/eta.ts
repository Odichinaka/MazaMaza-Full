import { place } from "./data/places";
import { lastFix } from "./location";
import { estimateTrip, legMinutes, type RouteSize } from "./pricing";
import { knownRoute, liveStop } from "./routing";
import type { Spot } from "./spots";
import type { RideRequest, Trip } from "./types";

/** Minutes to get in, or to hand over a package, at the pickup. */
const HANDOVER_MIN = 2;

export interface TripTimes {
  /** Until the driver reaches the pickup (0 once there). */
  toPickup: number;
  /** The whole pickup-to-drop-off drive, in the traffic of the time it's driven. */
  tripMin: number;
  /** Until the drop-off, from now. */
  leftToDrop: number;
  /** Clock time of arrival at the drop-off. */
  arriveAt: number;
}

/**
 * Live timings for a trip, for the rider, the driver and anyone following the tracking link.
 * `spot` is where the driver is: the time left is then the drive from there. Without it, the time the driver gave
 * counts down by the clock.
 */
export function tripTimes(trip: Trip, route: RouteSize, now: number, spot?: Spot | null): TripTimes {
  const tripMin = estimateTrip(route, trip.mode, trip.stage === "on_trip" ? trip.stageAt : (trip.scheduledFor ?? now)).minutes;
  const gone = (now - trip.stageAt) / 60_000;
  const left = (whole: number, targetId: string) => {
    if (!spot) return Math.max(1, Math.round(whole - gone));
    const drive = legMinutes(knownRoute(liveStop(spot), place(targetId)), trip.mode, now);
    return Math.max(1, Math.round(drive - Math.max(0, now - spot.at) / 60_000));
  };
  const toPickup = trip.stage === "to_pickup" ? left(trip.etaMin, trip.pickupId) : 0;
  const leftToDrop =
    trip.stage === "to_pickup"
      ? toPickup + HANDOVER_MIN + tripMin
      : trip.stage === "at_pickup"
        ? HANDOVER_MIN + tripMin
        : trip.stage === "on_trip"
          ? left(tripMin, trip.dropId)
          : 0;
  return { toPickup, tripMin, leftToDrop, arriveAt: now + leftToDrop * 60_000 };
}

/** The driver's own drive to a request's pickup, from this phone's position. Null when we don't know where they are. */
export function driveToPickup(req: RideRequest, now: number): { km: number; minutes: number } | null {
  const me = lastFix();
  if (!me) return null;
  const r = knownRoute(liveStop(me, FEED_STEP), place(req.pickupId));
  return { km: r.km, minutes: legMinutes(r, req.mode, now) };
}

/** The feed works out a drive for every request on screen, so it only looks again every 300 m or so. */
export const FEED_STEP = 0.003;
