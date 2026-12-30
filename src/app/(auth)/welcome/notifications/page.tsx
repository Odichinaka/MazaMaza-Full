"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RequireAccount } from "@/components/app/require-account";
import { PillButton } from "@/components/auth/auth-parts";
import { NotifyArt } from "@/components/auth/illustrations";
import { nextWelcomeStep, useRole } from "@/components/auth/onboarding";
import { WelcomeScreen } from "@/components/auth/welcome-screen";

const COPY = {
  passenger: ["Don't miss an offer", "We'll let you know when drivers reply, when your ride arrives and when it's time to pay."],
  driver: ["Hear about every passenger", "We'll let you know when passengers near you name a price, and when they accept yours."],
  rider: ["Hear about every delivery", "We'll let you know when someone near you has a parcel to send, and when they accept your price."],
};

function NotificationsStep() {
  const router = useRouter();
  const [title, subtitle] = COPY[useRole() ?? "passenger"];
  const [asking, setAsking] = useState(false);
  const next = () => router.push(nextWelcomeStep("notifications"));

  const allow = async () => {
    setAsking(true);
    try {
      if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
      // Register this device so alerts arrive even with the app closed.
      await (await import("@/lib/firebase/push-client")).enablePush();
    } catch {}
    next();
  };

  return (
    <WelcomeScreen
      centered
      title={title}
      subtitle={subtitle}
      art={<NotifyArt />}
    >
      <PillButton disabled={asking} onClick={allow}>
        {asking ? "Waiting for your browser…" : "Turn on notifications"}
      </PillButton>
      <PillButton tone="soft" disabled={asking} onClick={next}>
        Not now
      </PillButton>
    </WelcomeScreen>
  );
}

export default function NotificationsPage() {
  return (
    <RequireAccount>
      <NotificationsStep />
    </RequireAccount>
  );
}
