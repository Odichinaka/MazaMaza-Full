"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { takeNext } from "@/lib/next-path";
import { useStore } from "@/lib/store";
import { RideTogetherArt } from "./illustrations";
import { homePath } from "./onboarding";
import { RoleRows } from "./roles";
import { WelcomeScreen } from "./welcome-screen";

/** The start of sign-up: passenger, driver or rider. Each has its own sign-up from here on. */
export function RoleScreen() {
  const router = useRouter();
  const signedIn = useStore((s) => s.signedIn && !!s.customer.profile.name);

  // Already logged in: skip straight to where they were going.
  useEffect(() => {
    if (signedIn) router.replace(takeNext(homePath(useStore.getState().customer.role ?? "passenger")));
  }, [signedIn, router]);

  return (
    <WelcomeScreen centered back="/" title="How will you use Maza-Maza?" art={<RideTogetherArt />}>
      <RoleRows onPick={(role) => router.push(`/signup/${role}`)} />
      <p className="pt-1 text-center text-[1rem] text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-bold text-brand">
          Log in
        </Link>
      </p>
    </WelcomeScreen>
  );
}
