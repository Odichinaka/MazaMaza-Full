"use client";

import { useRouter } from "next/navigation";
import { RequireAccount } from "@/components/app/require-account";
import { nextWelcomeStep } from "@/components/auth/onboarding";
import { SelfieCamera } from "@/components/auth/selfie-camera";

export default function SelfiePage() {
  const router = useRouter();
  return (
    <RequireAccount>
      <SelfieCamera onClose={() => router.push("/welcome/verify")} onDone={() => router.push(nextWelcomeStep("verify"))} />
    </RequireAccount>
  );
}
