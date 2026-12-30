"use client";

import { useRouter } from "next/navigation";
import { RequireAccount } from "@/components/app/require-account";
import { PillButton } from "@/components/auth/auth-parts";
import { FaceCheckArt } from "@/components/auth/illustrations";
import { nextWelcomeStep, useRole } from "@/components/auth/onboarding";
import { WelcomeScreen } from "@/components/auth/welcome-screen";

const WHY = {
  passenger: "Drivers feel safer when they know a real person is booking. It only takes a quick selfie.",
  driver: "Passengers get into your car, so we check that every driver is a real person. It only takes a quick selfie.",
  rider: "Customers hand you their parcels, so we check that every rider is a real person. It only takes a quick selfie.",
};

export default function VerifyIntroPage() {
  const router = useRouter();
  const role = useRole() ?? "passenger";
  return (
    <RequireAccount>
      <WelcomeScreen
        onClose={() => router.push(nextWelcomeStep("verify"))}
        title="Quick selfie check"
        subtitle={WHY[role]}
        art={<FaceCheckArt />}
      >
        <PillButton onClick={() => router.push("/welcome/verify/camera")}>Continue</PillButton>
      </WelcomeScreen>
    </RequireAccount>
  );
}
