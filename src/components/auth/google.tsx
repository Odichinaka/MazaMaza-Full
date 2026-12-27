"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CLOUD } from "@/lib/firebase/env";
import { useStore } from "@/lib/store";
import { DEV_CODE_KEY, removeSession } from "./auth-parts";
import { pathAfterSignIn, type AuthIntent } from "./flows";

/** Google sign-in is Firebase's, so there is none in demo mode. */
export const GOOGLE_ON = CLOUD;

export function GoogleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="flex-none">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8a10.1 10.1 0 0 1-4.4 6.6v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.1z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.6-5.3l-7.1-5.5a13.2 13.2 0 0 1-19.7-6.9H4.5v5.7A22 22 0 0 0 24 46z" />
      <path fill="#FBBC05" d="M11.8 28.2a13.2 13.2 0 0 1 0-8.4v-5.7H4.5a22 22 0 0 0 0 19.8z" />
      <path fill="#EA4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3A22 22 0 0 0 4.5 14.1l7.3 5.7A13.1 13.1 0 0 1 24 10.8z" />
    </svg>
  );
}

/**
 * Signs in with Google, loads the account and moves on to the right screen. `start` must be called straight from
 * a tap: browsers block a window that opens later, so what it needs is fetched as soon as the screen shows.
 */
export function useGoogle(intent: AuthIntent) {
  const router = useRouter();
  const signIn = useStore((s) => s.signIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!GOOGLE_ON) return;
    void import("@/lib/firebase/auth");
    void import("@/lib/firebase/sync");
  }, []);

  /** True once signed in and on the way to the next screen. */
  const start = async () => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const { signInWithGoogle } = await import("@/lib/firebase/auth");
      const user = await signInWithGoogle();
      if (!user) return false;
      const { loadAccount } = await import("@/lib/firebase/sync");
      await loadAccount(user);
      removeSession(DEV_CODE_KEY);
      const { customer, locationAsked } = useStore.getState();
      signIn(customer.phone);
      router.push(pathAfterSignIn(intent, { named: !!customer.profile.name, locationAsked }));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in didn't work. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { start, busy, error };
}
