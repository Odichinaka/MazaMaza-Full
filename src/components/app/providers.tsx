"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Logo } from "@/components/ui/display";
import { CLOUD } from "@/lib/firebase/env";
import { onFix, resumeIfAllowed, startWatching } from "@/lib/location";
import { runReminders } from "@/lib/reminders";
import { startSimulation } from "@/lib/sim";
import { STORAGE_KEY, useStore } from "@/lib/store";

/** Cloud mode: real people answer through Firebase, so this tab only keeps its own clock jobs going. */
function startCloudTicker() {
  const id = window.setInterval(() => {
    const now = Date.now();
    useStore.getState().expireRequests(now);
    runReminders(now);
  }, 1000);
  return () => window.clearInterval(id);
}

/**
 * Loads saved data and keeps it live. Demo mode: open tabs share one copy and stand-in drivers and customers
 * answer. Cloud mode: Firebase sign-in and live data (lib/firebase/sync.ts).
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    const loaded = Promise.resolve(useStore.persist.rehydrate());
    if (CLOUD) {
      loaded
        .then(() => import("@/lib/firebase/sync"))
        .then((sync) => sync.startCloud())
        .catch((err) => console.error("Couldn't connect to Firebase:", err))
        .finally(() => alive && setReady(true));
    } else loaded.then(() => alive && setReady(true));
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) useStore.persist.rehydrate();
    };
    // In cloud mode Firebase keeps tabs in step; re-reading this tab's saved copy would only fight it.
    if (!CLOUD) window.addEventListener("storage", onStorage);
    resumeIfAllowed();
    // While you're sharing your live location, each new position goes to the share (every few seconds at most).
    const sharing = () => useStore.getState().liveShares.some((x) => !x.stopped && x.until > Date.now());
    if (sharing()) startWatching();
    let lastSent = 0;
    const stopSharingUpdates = onFix((fix) => {
      if (!sharing() || fix.at - lastSent < 5000) return;
      lastSent = fix.at;
      useStore.getState().updateLiveShares(fix);
    });
    const run = CLOUD ? startCloudTicker : startSimulation;
    let stop = run();
    // A page parked in the back/forward cache must let go of the simulation, or the tab you're
    // actually looking at waits for it forever. Take it back if the page is restored.
    const onHide = () => stop();
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) stop = run();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      alive = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      stopSharingUpdates();
      stop();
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
