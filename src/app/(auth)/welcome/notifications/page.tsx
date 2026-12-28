"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { RequireAccount } from "@/components/app/require-account";
import { PillButton } from "@/components/auth/auth-parts";
import { NotifyArt } from "@/components/auth/illustrations";
import { chosenRole, nextWelcomeStep } from "@/components/auth/onboarding";
import { WelcomeScreen } from "@/components/auth/welcome-screen";
import { CLOUD } from "@/lib/firebase/env";

const noUpdates = () => () => {};

function NotificationsStep() {
  const router = useRouter();
  // Read again whenever the page shows: they may have gone back and picked another role since.
  const role = useSyncExternalStore(noUpdates, chosenRole, () => "passenger" as const);
  const [asking, setAsking] = useState(false);
  const next = () => router.push(nextWelcomeStep("notifications"));

  const allow = async () => {
    setAsking(true);
    try {
      if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
      // Cloud mode: register this device so alerts arrive even with the app closed.
      if (CLOUD) await (await import("@/lib/firebase/push-client")).enablePush();
    } catch {}
    next();
  };

  return (
    <WelcomeScreen
      centered
      title={role === "passenger" ? "Don't miss an offer" : "Hear about every offer"}
      subtitle={
        role === "passenger"
          ? "We'll let you know when drivers reply, when your ride arrives and when it's time to pay."
          : "We'll let you know when customers near you name a price, and when they accept yours."
      }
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
