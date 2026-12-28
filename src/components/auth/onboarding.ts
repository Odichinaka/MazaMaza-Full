"use client";

import { takeNext } from "@/lib/next-path";
import { useStore } from "@/lib/store";
import { readSession, removeSession, writeSession } from "./auth-parts";

/** Which side someone picked on the welcome screen. It only steers the welcome steps, so it lives in the session. */
export const ROLE_KEY = "maza-role";
/** Set when the face check is opened from Account, so it returns there instead of carrying on with the welcome steps. */
export const VERIFY_RETURN_KEY = "maza-verify-return";
/** The vehicle to have ready on the driver application: "bike" for someone who picked Rider. Read once, then cleared. */
export const VEHICLE_KEY = "maza-signup-vehicle";

/** A driver takes passengers by car; a rider delivers parcels by motorbike. */
export type Role = "passenger" | "driver" | "rider";
export const chosenRole = (): Role => {
  const role = readSession(ROLE_KEY);
  return role === "driver" || role === "rider" ? role : "passenger";
};

type Step = "role" | "verify" | "location" | "notifications" | "pay";

/**
 * The welcome steps after someone names their account, like other ride apps:
 * passenger, driver or rider → face check → location → notifications → how you pay (passengers only).
 * Drivers and riders then go on to the driver application; passengers to where they were heading.
 */
export function nextWelcomeStep(after: Step): string {
  if (after === "verify") {
    const back = readSession(VERIFY_RETURN_KEY);
    if (back) {
      removeSession(VERIFY_RETURN_KEY);
      return back;
    }
  }
  const role = chosenRole();
  if (after === "role") return "/welcome/verify";
  if (after === "verify") return useStore.getState().locationAsked ? "/welcome/notifications" : "/welcome/location";
  if (after === "location") return "/welcome/notifications";
  if (after === "notifications" && role === "passenger") return "/welcome/pay";
  removeSession(ROLE_KEY);
  if (role === "passenger") return takeNext();
  writeSession(VEHICLE_KEY, role === "rider" ? "bike" : "car");
  return "/driver/signup";
}
