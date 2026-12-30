"use client";

import { Check, KeyRound, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Logo } from "@/components/ui/display";
import { naira } from "@/lib/format";
import { takeNext } from "@/lib/next-path";
import { ticketPrice, useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
import { ChoiceRow, DealIllustration } from "./auth-parts";
import { FLOWS, type AuthIntent } from "./flows";
import { GoogleIcon, useGoogle } from "./google";
import { homePath, pathAfterSetup, pickRole } from "./onboarding";

const LOGIN = { blurb: "Good to see you again.", title: "Log in" };
const SIGNUP: Record<Role, { blurb: string; title: string }> = {
  passenger: { blurb: "Name your price on every ride.", title: "Sign up as a passenger" },
  driver: { blurb: "Carry passengers. Keep every fare.", title: "Sign up as a driver" },
  rider: { blurb: "Deliver parcels. Keep every fare.", title: "Sign up as a rider" },
};

/** How to log in, or how to sign up as a passenger, driver or rider: a code to the phone, or Google. A password is an option they add later. */
export function ChoiceScreen({ intent, role }: { intent: AuthIntent; role?: Role }) {
  const router = useRouter();
  const signedIn = useStore((s) => s.signedIn);
  const named = useStore((s) => !!s.customer.profile.name);
  const started = useRef(false);
  const copy = role ? SIGNUP[role] : LOGIN;
  const verb = intent === "signup" ? "Sign up" : "Log in";
  const google = useGoogle(intent);

  // Remember the role for the steps ahead. Already logged in: skip straight to where they were going.
  useEffect(() => {
    if (role) pickRole(role);
    if (!signedIn || !named || started.current) return;
    router.replace(role ? pathAfterSetup(role) : takeNext(homePath(useStore.getState().customer.role ?? "passenger")));
  }, [signedIn, named, role, router]);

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
        <DealIllustration role={role} />
        <p className="text-center text-[1.15rem] font-semibold lg:text-[1.3rem]">{copy.blurb}</p>
      </section>

      <section className="flex flex-1 flex-col px-6 pt-8 pb-[calc(20px+env(safe-area-inset-bottom))] lg:justify-center">
        <div className="mx-auto grid w-full max-w-md gap-6">
          <h1 className="text-[1.85rem] leading-tight font-bold tracking-tight">{copy.title}</h1>
          <div className="grid gap-3">
            <ChoiceRow icon={<Smartphone size={22} aria-hidden />} label={`${verb} with phone`} sub="We'll text you a code" onClick={() => go(FLOWS[intent].phone)} />
            <ChoiceRow icon={<GoogleIcon />} label={`${verb} with Google`} sub={google.busy ? "Opening Google…" : "No code needed"} disabled={google.busy} onClick={() => void withGoogle()} />
            {intent === "login" && (
              <ChoiceRow icon={<KeyRound size={22} aria-hidden />} label="Log in with password" sub="Use your email, if you've set a password" onClick={() => go("/login/password")} />
            )}
            {google.error && (
              <p role="alert" className="text-[0.9rem] font-semibold text-danger">
                {google.error}
              </p>
            )}
          </div>
          {role === "passenger" && <p className="text-[0.9rem] text-muted">Next you&apos;ll add your name and email, and then you can book.</p>}
          {(role === "driver" || role === "rider") && <WorkNeeds role={role} />}
          <div className="grid gap-2 text-[1rem] text-muted">
            <p>
              {intent === "signup" ? "Already have an account?" : "New to Maza-Maza?"}{" "}
              <Link href={intent === "signup" ? "/login" : "/signup"} className="font-bold text-brand">
                {intent === "signup" ? "Log in" : "Sign up"}
              </Link>
            </p>
            {role && (
              <p>
                Not a {role}?{" "}
                <Link href="/signup" className="font-bold text-brand">
                  Change
                </Link>
              </p>
            )}
          </div>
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

/** What drivers and riders should have ready before they start, and what working costs. */
function WorkNeeds({ role }: { role: "driver" | "rider" }) {
  const price = useStore((s) => ticketPrice(s, role === "rider" ? "bike" : "car"));
  const needs =
    role === "rider"
      ? ["Your NIN", "Class A licence", "Motorbike papers", "A guarantor"]
      : ["Your NIN", "Class B licence", "Car papers", "A guarantor"];
  return (
    <section className="grid gap-3 rounded-2xl bg-surface-2 p-4">
      <h2 className="font-bold">What you&apos;ll need</h2>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-[0.92rem]">
        {needs.map((n) => (
          <li key={n} className="flex items-center gap-2">
            <Check size={16} strokeWidth={2.6} className="flex-none text-brand" aria-hidden /> {n}
          </li>
        ))}
      </ul>
      <p className="border-t border-line pt-3 text-[0.9rem] text-muted">
        No commission. You buy a <b className="text-ink">{naira(price)}</b> day ticket only on the days you {role === "rider" ? "ride" : "drive"}.
      </p>
    </section>
  );
}
