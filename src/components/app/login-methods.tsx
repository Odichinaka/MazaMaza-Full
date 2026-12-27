"use client";

import { ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { GoogleIcon } from "@/components/auth/google";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/controls";
import { Sheet } from "@/components/ui/sheet";
import type { LoginMethods } from "@/lib/firebase/auth";
import { CLOUD } from "@/lib/firebase/env";
import { toast } from "@/lib/toasts";
import type { Side } from "@/lib/types";

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");

/** How this account can log in (phone, Google). Null until known, and always in demo mode. */
export function useLoginMethods() {
  const [methods, setMethods] = useState<LoginMethods | null>(null);
  const refresh = useCallback(async () => {
    if (CLOUD) setMethods(await (await import("@/lib/firebase/auth")).loginMethods());
  }, []);
  useEffect(() => {
    if (!CLOUD) return;
    void import("@/lib/firebase/auth").then((auth) => auth.loginMethods()).then(setMethods, () => {});
  }, []);
  return { methods, refresh };
}

/** Connects Google to this account, or shows which Google account is connected. */
export function GoogleRow({ audience, methods, onChange }: { audience: Side; methods: LoginMethods; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const row = "flex items-center gap-3 rounded-xl border-[1.5px] border-line px-3 py-2.5 text-left";

  if (methods.google) {
    return (
      <div className={row}>
        <GoogleIcon />
        <span className="min-w-0 flex-1">
          <b className="block text-[0.92rem]">Google</b>
          <small className="block truncate text-[0.78rem] text-muted">Connected: {methods.google.email}</small>
        </span>
      </div>
    );
  }

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { connectGoogle } = await import("@/lib/firebase/auth");
      if (!(await connectGoogle())) return;
      await onChange();
      toast(audience, "Google connected. You can log in with it now.");
    } catch (err) {
      toast(audience, message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" disabled={busy} onClick={() => void connect()} className={`${row} enabled:hover:border-ink disabled:opacity-60`}>
      <GoogleIcon />
      <span className="min-w-0 flex-1">
        <b className="block text-[0.92rem]">{busy ? "Opening Google…" : "Connect Google"}</b>
        <small className="block text-[0.78rem] text-muted">Log in even when a code doesn&apos;t come.</small>
      </span>
      <ChevronRight size={18} className="flex-none text-muted" aria-hidden />
    </button>
  );
}

/** For someone who joined with Google: checks their number with a code, so it logs in to this same account. */
export function VerifyPhoneSheet({ phone, open, onClose, onDone }: { phone: string; open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      const { sendCode } = await import("@/lib/firebase/auth");
      setDevCode((await sendCode(phone)).devCode ?? "");
      setCode("");
      setSent(true);
    });

  const check = () =>
    run(async () => {
      const { linkPhone } = await import("@/lib/firebase/auth");
      await linkPhone(phone, code);
      await onDone();
    });

  return (
    <Sheet open={open} onClose={onClose} title="Verify your number">
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void (sent ? check() : send());
        }}
      >
        <p className="text-[0.95rem] text-muted">
          {sent ? "Enter the code we sent by SMS to " : "Log in with this number as well as Google. We'll text a code to "}
          <b className="tabular text-ink">{phone}</b>.
        </p>
        {devCode && (
          <p className="rounded-xl bg-brand-soft px-3 py-2 text-[0.88rem]">
            Test mode, no text sent. Your code is <b className="tabular">{devCode}</b>.
          </p>
        )}
        {sent && (
          <Field
            id="phone-code"
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        )}
        {error && (
          <p role="alert" className="text-[0.88rem] font-semibold text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" block disabled={busy || (sent && code.length !== 6)}>
          {busy ? (sent ? "Checking…" : "Sending code…") : sent ? "Verify number" : "Text me a code"}
        </Button>
        {sent && (
          <button type="button" disabled={busy} onClick={() => void send()} className="justify-self-center text-[0.92rem] font-semibold text-brand">
            Send a new code
          </button>
        )}
      </form>
    </Sheet>
  );
}
