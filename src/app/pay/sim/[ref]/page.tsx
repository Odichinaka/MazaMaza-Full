"use client";

import { FlaskConical } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppProvider } from "@/components/app/providers";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/display";
import { CLOUD } from "@/lib/firebase/env";
import { naira } from "@/lib/format";

/**
 * Stand-in for Paystack's checkout while no PAYSTACK_SECRET_KEY is set (never in production). "Pay" marks
 * the simulated payment paid and returns to the wallet, which then checks it like a real one.
 */
export default function SimulatedCheckoutPage() {
  return (
    <AppProvider>
      <SimulatedCheckout />
    </AppProvider>
  );
}

function SimulatedCheckout() {
  const { ref } = useParams<{ ref: string }>();
  const router = useRouter();
  const [amount, setAmount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!CLOUD) return;
    let alive = true;
    Promise.all([import("firebase/firestore"), import("@/lib/firebase/client")])
      .then(([{ doc, getDoc }, { firestore }]) => getDoc(doc(firestore(), "payments", ref)))
      .then((snap) => alive && setAmount((snap.data()?.amount as number | undefined) ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ref]);

  const pay = async () => {
    setBusy(true);
    setError("");
    try {
      const { simulatePaid } = await import("@/lib/firebase/actions");
      await simulatePaid(ref);
      router.replace(`/driver/wallet?reference=${encodeURIComponent(ref)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't complete the test payment.");
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4">
      <div className="grid w-full max-w-sm gap-4 rounded-3xl border-[1.5px] border-line bg-surface p-5">
        <Logo dark={false} />
        <p className="flex items-center gap-2 rounded-xl bg-danfo-soft px-3 py-2 text-[0.84rem] font-semibold">
          <FlaskConical size={16} aria-hidden /> Test checkout. No real money moves.
        </p>
        <div>
          <p className="kicker">Wallet top-up</p>
          <p className="tabular font-display text-[2rem] font-extrabold tracking-tight">{amount === null ? "…" : naira(amount)}</p>
          <p className="truncate font-mono text-[0.7rem] text-muted">{ref}</p>
        </div>
        {error && (
          <p role="alert" className="text-[0.88rem] font-semibold text-danger">
            {error}
          </p>
        )}
        <Button size="lg" block disabled={busy} onClick={() => void pay()}>
          {busy ? "Paying…" : "Pay (test)"}
        </Button>
        <button type="button" onClick={() => router.replace("/driver/wallet?cancelled=1")} className="justify-self-center text-[0.88rem] font-bold text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
