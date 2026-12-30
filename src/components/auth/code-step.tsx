"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useNow } from "@/hooks/use-now";
import { RECAPTCHA_ID, SMS_PROVIDER, SMS_SENDER_NAME } from "@/lib/firebase/env";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import { AuthStep, DEV_CODE_KEY, PHONE_KEY, PillButton, readSession, removeSession, writeSession } from "./auth-parts";
import { FLOWS, pathAfterSignIn, type AuthIntent } from "./flows";
import { GoogleIcon, useGoogle } from "./google";
import { RoleBadge } from "./roles";

const LENGTH = 6;

export function CodeStep({ intent }: { intent: AuthIntent }) {
  const router = useRouter();
  const signIn = useStore((s) => s.signIn);
  const [phone] = useState(() => readSession(PHONE_KEY));
  const [code, setCode] = useState<string[]>(Array(LENGTH).fill(""));
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [devCode, setDevCode] = useState(() => readSession(DEV_CODE_KEY));
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const now = useNow(1000);
  const wait = Math.max(0, 30 - Math.floor((now - sentAt) / 1000));
  const value = code.join("");
  const flow = FLOWS[intent];
  const google = useGoogle(intent);

  useEffect(() => {
    if (!phone) router.replace(flow.phone);
  }, [phone, router, flow.phone]);

  // Locked while a code is being checked: a "wrong" answer empties the boxes, and would take newly typed digits with it.
  const setFrom = (start: number, text: string) => {
    if (checking) return;
    const chars = text.replace(/\D/g, "").slice(0, LENGTH - start).split("");
    if (!chars.length) return;
    const next = [...code];
    chars.forEach((c, i) => (next[start + i] = c));
    setCode(next);
    boxes.current[Math.min(LENGTH - 1, start + chars.length)]?.focus();
  };

  const finish = () => {
    signIn(phone);
    const { customer, locationAsked } = useStore.getState();
    router.push(pathAfterSignIn(intent, { named: !!customer.profile.name, locationAsked }));
  };

  const verify = async () => {
    if (value.length !== LENGTH || checking) return;
    setChecking(true);
    setError("");
    try {
      const [{ confirmCode }, { loadAccount }] = await Promise.all([import("@/lib/firebase/auth"), import("@/lib/firebase/sync")]);
      const user = await confirmCode(phone, value);
      // Load the account first, so a returning customer on a new phone isn't treated as new.
      await loadAccount(user);
      removeSession(DEV_CODE_KEY);
      finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't check that code. Try again.");
      setCode(Array(LENGTH).fill(""));
      boxes.current[0]?.focus();
      setChecking(false);
    }
  };

  const resend = async () => {
    setError("");
    try {
      const { sendCode } = await import("@/lib/firebase/auth");
      const { devCode: next } = await sendCode(phone);
      if (next) writeSession(DEV_CODE_KEY, next);
      setDevCode(next ?? "");
      setSentAt(Date.now());
      toast("customer", "New code sent by SMS.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send a new code. Try again.");
    }
  };

  return (
    <AuthStep
      title="Enter the code"
      badge={intent === "signup" && <RoleBadge />}
      back={flow.phone}
      footer={
        <PillButton disabled={value.length !== LENGTH || checking} onClick={() => void verify()}>
          {checking ? "Checking…" : "Continue"}
        </PillButton>
      }
    >
      <div className="grid gap-1.5 text-muted">
        <p className="text-[1.02rem] leading-snug">
          We sent a {LENGTH}-digit code by SMS to <b className="tabular whitespace-nowrap text-ink">{phone}</b>.
        </p>
        {SMS_PROVIDER === "bulksms" && SMS_SENDER_NAME && !devCode && (
          <p className="text-[0.9rem] leading-snug">
            It may come from <b className="font-semibold text-ink">{SMS_SENDER_NAME}</b>, the service that sends our codes.
          </p>
        )}
      </div>
      {devCode && (
        <p className="rounded-xl bg-brand-soft px-3 py-2 text-[0.88rem]">
          Test mode, no text sent. Your code is <b className="tabular">{devCode}</b>.
        </p>
      )}
      <form
        className="grid grid-cols-6 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
      >
        {code.map((c, i) => (
          <input
            key={i}
            ref={(el) => {
              boxes.current[i] = el;
            }}
            aria-label={`Digit ${i + 1}`}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            autoFocus={i === 0}
            maxLength={LENGTH}
            readOnly={checking}
            value={c}
            onChange={(e) => setFrom(i, e.target.value)}
            onKeyDown={(e) => {
              if (checking) return;
              if (e.key === "Backspace" && !code[i] && i > 0) {
                const next = [...code];
                next[i - 1] = "";
                setCode(next);
                boxes.current[i - 1]?.focus();
              }
              if (e.key === "Backspace" && code[i]) {
                const next = [...code];
                next[i] = "";
                setCode(next);
                e.preventDefault();
              }
            }}
            onPaste={(e) => {
              e.preventDefault();
              setFrom(0, e.clipboardData.getData("text"));
            }}
            className={`tabular aspect-[4/5] w-full min-w-0 rounded-xl text-center text-[1.5rem] font-bold outline-none ${c ? "border-2 border-brand bg-surface" : "border-2 border-transparent bg-surface-2 focus:border-brand focus:bg-surface"}`}
          />
        ))}
        <button type="submit" className="sr-only">
          Continue
        </button>
      </form>
      {error && (
        <p role="alert" className="text-[0.9rem] font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-2 text-[0.95rem]">
        {wait > 0 ? (
          <p className="text-muted">
            Resend code in <span className="tabular font-semibold text-ink">0:{String(wait).padStart(2, "0")}</span>
          </p>
        ) : (
          <button type="button" className="justify-self-start font-semibold text-brand" onClick={() => void resend()}>
            Send a new code
          </button>
        )}
        <button type="button" onClick={() => router.push(flow.phone)} className="justify-self-start font-semibold text-muted">
          Wrong number? Change it
        </button>
      </div>
      <div className="grid gap-3 border-t border-line pt-5">
        <p className="text-[0.95rem] text-muted">Code not coming?</p>
        <button
          type="button"
          disabled={google.busy || checking}
          onClick={() => void google.start()}
          className="flex min-h-13 items-center justify-center gap-3 rounded-full border-[1.5px] border-line bg-surface px-4 font-semibold transition-colors enabled:hover:border-ink disabled:opacity-60"
        >
          <GoogleIcon /> {google.busy ? "Opening Google…" : "Continue with Google"}
        </button>
        {google.error && (
          <p role="alert" className="text-[0.9rem] font-semibold text-danger">
            {google.error}
          </p>
        )}
      </div>
      {/* For "Send a new code": Firebase's invisible "not a robot" check attaches here. */}
      {SMS_PROVIDER === "firebase" && <div id={RECAPTCHA_ID} />}
    </AuthStep>
  );
}
