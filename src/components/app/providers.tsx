"use client";

import { Unplug, WifiOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Logo } from "@/components/ui/display";
import { CONNECTED } from "@/lib/firebase/env";
import { onFixEvery, resumeIfAllowed, startWatching } from "@/lib/location";
import { runReminders } from "@/lib/reminders";
import { useStore } from "@/lib/store";

/** Jobs that follow the clock: offers running out, and reminders. */
function startTicker() {
  const id = window.setInterval(() => {
    const now = Date.now();
    useStore.getState().expireRequests(now);
    runReminders(now);
  }, 1000);
  return () => window.clearInterval(id);
}

/** Signs back in, loads the account and keeps it live (lib/firebase/sync.ts). Without a connection it says so and stops. */
export function AppProvider({ children }: { children: ReactNode }) {
  return CONNECTED ? <Live>{children}</Live> : <NotConnected />;
}

function Live({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.resolve(useStore.persist.rehydrate())
      .then(() => import("@/lib/firebase/sync"))
      .then((sync) => sync.startCloud())
      .catch((err) => console.error("Couldn't connect to Firebase:", err))
      .finally(() => alive && setReady(true));
    resumeIfAllowed();
    // While you're sharing your live location, each new position goes to the share (every few seconds at most).
    const sharing = () => useStore.getState().liveShares.some((x) => !x.stopped && x.until > Date.now());
    if (sharing()) startWatching();
    const stopSharingUpdates = onFixEvery(5000, (fix) => {
      if (sharing()) useStore.getState().updateLiveShares(fix);
    });
    const stopTicker = startTicker();
    return () => {
      alive = false;
      stopSharingUpdates();
      stopTicker();
    };
  }, []);

  if (!ready) {
    return (
      <div className="grid h-dvh place-items-center bg-bg" aria-busy="true" aria-label="Loading Maza-Maza">
        <span className="animate-blink">
          <Logo dark={false} size="lg" />
        </span>
      </div>
    );
  }
  return (
    <>
      <OfflineBanner />
      {children}
    </>
  );
}

/** A copy of the site that was put online without its settings. Nothing here could reach a real driver, so nothing opens. */
function NotConnected() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
      <div className="grid max-w-sm justify-items-center gap-3">
        <Logo dark={false} size="lg" />
        <Unplug size={32} className="mt-4 text-muted" aria-hidden />
        <h1 className="font-display text-xl font-bold">This copy of Maza-Maza isn&apos;t connected</h1>
        <p className="text-muted">It can&apos;t reach any drivers or customers, so you can&apos;t book or drive from here. Use the link Maza-Maza gave you.</p>
      </div>
    </main>
  );
}

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-ink px-4 pt-[calc(env(safe-area-inset-top)+8px)] pb-2 text-[0.84rem] font-semibold text-bg">
      <WifiOff size={16} aria-hidden /> You&apos;re offline. We&apos;ll update offers and trips when you&apos;re back.
    </div>
  );
}
