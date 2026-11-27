"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CLOUD } from "@/lib/firebase/env";
import { toast } from "@/lib/toasts";
import type { Side } from "@/lib/types";

type State = "hidden" | "ask" | "blocked" | "install";

/** Offers to turn on alerts that arrive with the app closed, for people who said "Not now" at sign-up. */
export function PushPrompt({ audience }: { audience: Side }) {
  const [state, setState] = useState<State>("hidden");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!CLOUD || typeof window === "undefined") return;
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    const installed = window.matchMedia("(display-mode: standalone)").matches;
    let next: State = "hidden";
    if (!("Notification" in window) || !("PushManager" in window)) next = ios && !installed ? "install" : "hidden";
    else if (Notification.permission === "default") next = "ask";
    else if (Notification.permission === "denied") next = "blocked";
    // Checking browser features once on mount; nothing to subscribe to.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(next);
  }, []);

  if (state === "hidden") return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        const ok = await (await import("@/lib/firebase/push-client")).enablePush();
        toast(audience, ok ? "Alerts are on. We'll tell you even when Maza-Maza is closed." : "Alerts are on while Maza-Maza is open.");
        setState("hidden");
      } else setState(permission === "denied" ? "blocked" : "ask");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-start gap-3 rounded-2xl border-[1.5px] border-line bg-surface p-3.5">
      <BellRing size={22} className="mt-0.5 flex-none text-brand" aria-hidden />
      <div className="grid min-w-0 flex-1 gap-2">
        {state === "ask" && (
          <>
            <p className="text-[0.9rem]">
              <b>Get alerts with the app closed.</b> {audience === "driver" ? "When a customer picks you, messages and scheduled pickups." : "When drivers reply, your ride arrives and messages."}
            </p>
            <Button size="sm" disabled={busy} onClick={() => void turnOn()} className="justify-self-start">
              {busy ? "Waiting for your browser…" : "Turn on alerts"}
            </Button>
          </>
        )}
        {state === "blocked" && (
          <p className="text-[0.88rem] text-muted">Alerts are blocked for Maza-Maza. Turn them on in your browser&apos;s site settings to hear about offers and trips with the app closed.</p>
        )}
        {state === "install" && (
          <p className="text-[0.88rem] text-muted">
            On iPhone, alerts need Maza-Maza on your home screen: tap Share, then <b>Add to Home Screen</b>, and open it from there.
          </p>
        )}
      </div>
    </div>
  );
}
