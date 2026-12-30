"use client";

import { takeNext } from "@/lib/next-path";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import { forgetPick, homePath, pathAfterSetup, pickedRole } from "./onboarding";

/** Log in and sign up are separate journeys. Sign-up asks for a role first; then both take a phone code or Google. */
export type AuthIntent = "login" | "signup";

export const FLOWS: Record<AuthIntent, { start: string; phone: string; verify: string }> = {
  login: { start: "/login", phone: "/login/phone", verify: "/login/verify" },
  signup: { start: "/signup", phone: "/signup/phone", verify: "/signup/verify" },
};

/** The screen before the phone number: for sign-up, the one for the role they picked. */
export function startPath(intent: AuthIntent) {
  const role = intent === "signup" && pickedRole();
  return role ? `/signup/${role}` : FLOWS[intent].start;
}

/** Where someone goes once they're signed in. An account "exists" once it has a name. */
export function pathAfterSignIn(intent: AuthIntent, account: { named: boolean; locationAsked: boolean }) {
  if (!account.named) {
    if (intent === "login") toast("customer", "No account yet, so let's create one.");
    return "/welcome";
  }
  const role = pickedRole();
  if (intent === "signup") {
    toast("customer", "You already have an account, so we logged you in.");
    // They came to drive or deliver, so take them to that application.
    if (role && account.locationAsked) return pathAfterSetup(role);
  } else forgetPick(); // left over from a sign-up they didn't finish
  return account.locationAsked ? takeNext(homePath(useStore.getState().customer.role ?? "passenger")) : "/welcome/location";
}
