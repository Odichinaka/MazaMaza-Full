"use client";

import { useSyncExternalStore } from "react";
import { takeNext } from "@/lib/next-path";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
import { readSession, removeSession, writeSession } from "./auth-parts";

/** What someone picked on the first sign-up screen. It's kept in this tab until their account exists and can hold it. */
const ROLE_KEY = "maza-role";
/** Set when the face check is opened from Account, so it returns there instead of carrying on with the welcome steps. */
export const VERIFY_RETURN_KEY = "maza-verify-return";

export const pickRole = (role: Role) => writeSession(ROLE_KEY, role);
export const forgetPick = () => removeSession(ROLE_KEY);
export const pickedRole = (): Role | null => {
  const role = readSession(ROLE_KEY);
  return role === "passenger" || role === "driver" || role === "rider" ? role : null;
};
/** Their pick in this tab, or what their account was registered as. */
export const chosenRole = (): Role => pickedRole() ?? useStore.getState().customer.role ?? "passenger";

const noUpdates = () => () => {};
/** The pick, read again whenever the page shows: they may have gone back and picked another role since. */
export const usePickedRole = () => useSyncExternalStore(noUpdates, pickedRole, () => null);
export function useRole(): Role | null {
  const saved = useStore((s) => s.customer.role);
  return usePickedRole() ?? saved ?? null;
}

/** Each role's own side of the app. Drivers and riders who haven't applied yet go to their application. */
export function homePath(role: Role) {
  if (role === "passenger") return "/ride";
  return useStore.getState().driver.status === "none" ? "/driver/signup" : "/driver";
}

/** The end of signing up: passengers go back to what they were doing, drivers and riders to their side. */
export function pathAfterSetup(role: Role) {
  const next = takeNext();
  if (role !== "passenger") return homePath(role);
  forgetPick();
  return next;
}

type Step = "role" | "verify" | "location" | "notifications" | "pay";

/**
 * The welcome steps after someone names their account, like other ride apps:
 * face check → location → notifications → how you pay (passengers only).
 * Drivers and riders then go on to their application; passengers to where they were heading.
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
  return pathAfterSetup(role);
}
