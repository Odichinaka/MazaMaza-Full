"use client";

import { ChevronRight, KeyRound, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Logo } from "@/components/ui/display";
import { takeNext } from "@/lib/next-path";
import { useStore } from "@/lib/store";
import { DealIllustration } from "./auth-parts";
import { FLOWS } from "./flows";
import { GOOGLE_ON, GoogleIcon, useGoogle } from "./google";

const COPY = {
  login: {
    blurb: "Good to see you again.",
    title: "Log in",
    phone: "Log in with phone",
    google: "Log in with Google",
    switchText: "New to Maza-Maza?",
    switchLabel: "Sign up",
    switchHref: "/signup",
  },
  signup: {
    blurb: "Name your price on every ride.",
    title: "Create your account",
    phone: "Sign up with phone",
    google: "Sign up with Google",
    switchText: "Already have an account?",
    switchLabel: "Log in",
    switchHref: "/login",
  },
};

function Choice({ icon, label, sub, onClick, disabled }: { icon: ReactNode; label: string; sub: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-16 items-center gap-4 rounded-2xl border-[1.5px] border-line bg-surface px-4 py-3 text-left transition-colors enabled:hover:border-ink disabled:opacity-60"
    >
      <span className="grid size-11 flex-none place-items-center rounded-full bg-surface-2 text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <b className="block text-[1.05rem] font-semibold">{label}</b>
        <small className="block text-[0.84rem] text-muted">{sub}</small>
      </span>
      <ChevronRight size={20} className="flex-none text-muted" aria-hidden />
    </button>
  );
}

/** The first screen of log in and of sign up: a code to the phone, or Google. A password is an option they add later. */
export function ChoiceScreen({ intent }: { intent: "login" | "signup" }) {
  const router = useRouter();
  const signedIn = useStore((s) => s.signedIn);
  const named = useStore((s) => !!s.customer.profile.name);
  const started = useRef(false);
  const copy = COPY[intent];
  const google = useGoogle(intent);

  // Already logged in: skip straight to where they were going.
  useEffect(() => {
    if (signedIn && named && !started.current) router.replace(takeNext());
  }, [signedIn, named, router]);

  // Next keeps visited pages alive in the background, so start fresh whenever this one is hidden.
  useEffect(
    () => () => {
      started.current = false;
    },
    [],
  );

  const go = (href: string) => {
    started.current = true;
    router.push(href);
  };

  // useGoogle picks the next screen, so hold off the "already logged in" jump above while it works.
  const withGoogle = async () => {
    started.current = true;
    if (!(await google.start())) started.current = false;
  };

  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:grid lg:grid-cols-2">
      <section className="on-hero relative flex flex-none flex-col items-center justify-end gap-5 bg-hero px-6 pt-[calc(env(safe-area-inset-top)+64px)] pb-8 text-on-hero lg:justify-center">
        <Link href="/" aria-label="Maza-Maza home" className="absolute top-[calc(env(safe-area-inset-top)+16px)] left-5">
          <Logo />
        </Link>
        <DealIllustration />
        <p className="text-center text-[1.15rem] font-semibold lg:text-[1.3rem]">{copy.blurb}</p>
      </section>

      <section className="flex flex-1 flex-col px-6 pt-8 pb-[calc(20px+env(safe-area-inset-bottom))] lg:justify-center">
        <div className="mx-auto grid w-full max-w-md gap-6">
          <h1 className="text-[1.85rem] leading-tight font-bold tracking-tight">{copy.title}</h1>
          <div className="grid gap-3">
            <Choice icon={<Smartphone size={22} aria-hidden />} label={copy.phone} sub="We'll text you a code" onClick={() => go(FLOWS[intent].phone)} />
            {GOOGLE_ON && (
              <Choice icon={<GoogleIcon />} label={copy.google} sub={google.busy ? "Opening Google…" : "No code needed"} disabled={google.busy} onClick={() => void withGoogle()} />
            )}
            {intent === "login" && (
              <Choice icon={<KeyRound size={22} aria-hidden />} label="Log in with password" sub="Use your email, if you've set a password" onClick={() => go("/login/password")} />
            )}
            {google.error && (
              <p role="alert" className="text-[0.9rem] font-semibold text-danger">
                {google.error}
              </p>
            )}
          </div>
          {intent === "signup" && <p className="text-[0.9rem] text-muted">Next you&apos;ll add your name and email. You can set a password later in your profile if you want one.</p>}
          <p className="text-[1rem] text-muted">
            {copy.switchText}{" "}
            <Link href={copy.switchHref} className="font-bold text-brand">
              {copy.switchLabel}
            </Link>
          </p>
        </div>
        <p className="mx-auto mt-auto w-full max-w-md pt-10 text-[0.82rem] leading-relaxed text-muted">
          By continuing, you agree to our{" "}
          <Link href="/terms" className="text-brand underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-brand underline">
            Privacy Policy
          </Link>
          , and confirm you&apos;re over 18.
        </p>
      </section>
    </div>
  );
}
