"use client";

import { useRouter } from "next/navigation";
import { RequireAccount } from "@/components/app/require-account";
import { RideTogetherArt } from "@/components/auth/illustrations";
import { nextWelcomeStep, pickRole } from "@/components/auth/onboarding";
import { RoleRows } from "@/components/auth/roles";
import { WelcomeScreen } from "@/components/auth/welcome-screen";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

/** Only for people who made their account from Log in, so they never saw the first sign-up screen. */
export default function RolePage() {
  const router = useRouter();
  const setRole = useStore((s) => s.setRole);
  const pick = (role: Role) => {
    pickRole(role);
    setRole(role);
    router.push(nextWelcomeStep("role"));
  };
  return (
    <RequireAccount>
      <WelcomeScreen centered back="/welcome" title="How will you use Maza-Maza?" art={<RideTogetherArt />}>
        <RoleRows onPick={pick} />
      </WelcomeScreen>
    </RequireAccount>
  );
}
