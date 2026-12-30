"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthStep, PHONE_KEY, PillButton, readSession } from "@/components/auth/auth-parts";
import { useGoogle } from "@/components/auth/google";
import { nextWelcomeStep, usePickedRole } from "@/components/auth/onboarding";
import { RoleBadge } from "@/components/auth/roles";
import { fullPhone, isMobile, localDigits, spacedDigits } from "@/lib/phone";
import { useStore } from "@/lib/store";

const INTRO = {
  passenger: "Drivers see your first name when you book. We send receipts to your email.",
  driver: "Use your name as it is on your driver's licence. Passengers see your first name.",
  rider: "Use your name as it is on your driver's licence. Customers see your first name.",
};

const input =
  "min-h-14 w-full rounded-xl border-2 border-transparent bg-surface-2 px-4 text-[1.05rem] font-semibold outline-none placeholder:font-normal placeholder:text-muted focus:border-brand focus:bg-surface";

export default function NamePage() {
  const router = useRouter();
  const s = useStore();
  const google = useGoogle("login");
  const uid = s.customer.profile.id;
  const role = usePickedRole();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  // Only for someone who came in with Google, who hasn't given a number yet. Not checked with a code.
  const [viaGoogle, setViaGoogle] = useState(false);
  const [digits, setDigits] = useState("");
  const [switching, setSwitching] = useState(false);
  const leaving = useRef(false);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const ok = first.trim().length > 0 && last.trim().length > 0 && emailOk && (!viaGoogle || isMobile(digits));

  useEffect(() => {
    if (s.signedIn) leaving.current = false;
    else if (!leaving.current) router.replace("/signup");
  }, [s.signedIn, router]);

  // Google already told us their name and email, and they may have typed a number on the way here.
  useEffect(() => {
    let gone = false;
    void (async () => {
      const methods = await (await import("@/lib/firebase/auth")).loginMethods();
      if (gone || !methods) return;
      setViaGoogle(!!methods.google && !methods.phone);
      if (!methods.google) return;
      const [given, ...family] = methods.google.name.trim().split(/\s+/);
      const { email: known } = methods.google;
      setFirst((v) => v || given || "");
      setLast((v) => v || family.join(" "));
      setEmail((v) => v || known);
      setDigits((v) => v || localDigits(readSession(PHONE_KEY)));
    })();
    return () => {
      gone = true;
    };
  }, [uid]);

  const save = () => {
    if (!ok) return;
    s.setProfile({ name: `${first.trim()} ${last.trim()}`, email: email.trim().toLowerCase(), ...(viaGoogle && { phone: fullPhone(digits) }) });
    if (role) s.setRole(role);
    router.push(role ? nextWelcomeStep("role") : "/welcome/role");
  };

  // They used Google but already have a phone account: drop the empty Google one, so Google can be connected later.
  const switchToPhone = async () => {
    leaving.current = true;
    setSwitching(true);
    const { leaveEmptyAccount } = await import("@/lib/firebase/auth");
    await leaveEmptyAccount();
    setSwitching(false);
    router.push("/login/phone");
  };

  return (
    <AuthStep
      title="About you"
      badge={<RoleBadge />}
      footer={
        <PillButton disabled={!ok} onClick={save}>
          Continue
        </PillButton>
      }
    >
      <p className="text-[1.02rem] text-muted">{INTRO[role ?? "passenger"]}</p>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor="first" className="sr-only">
          First name
        </label>
        <input id="first" autoFocus autoComplete="given-name" placeholder="First name" value={first} onChange={(e) => setFirst(e.target.value)} className={input} />
        <label htmlFor="last" className="sr-only">
          Last name
        </label>
        <input id="last" autoComplete="family-name" placeholder="Last name" value={last} onChange={(e) => setLast(e.target.value)} className={input} />
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        {email.includes("@") && !emailOk && <p className="text-[0.88rem] font-semibold text-danger">Check your email address.</p>}
        {viaGoogle && (
          <>
            <label htmlFor="phone" className="sr-only">
              Phone number
            </label>
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="Phone number"
              value={spacedDigits(digits)}
              onChange={(e) => setDigits(localDigits(e.target.value))}
              className={`tabular ${input}`}
            />
            <p className={`text-[0.88rem] ${digits.length === 10 && !isMobile(digits) ? "font-semibold text-danger" : "text-muted"}`}>
              {digits.length === 10 && !isMobile(digits) ? "Nigerian mobile numbers start with 7, 8 or 9 after +234." : "So our team can reach you if you need help on a trip."}
            </p>
          </>
        )}
        <button type="submit" className="sr-only">
          Continue
        </button>
      </form>
      {!s.customer.profile.name && (
        <p className="text-[0.95rem] text-muted">
          Already have an account?{" "}
          <button type="button" disabled={google.busy || switching} onClick={() => void (viaGoogle ? switchToPhone() : google.start())} className="font-bold text-brand disabled:opacity-60">
            {viaGoogle ? "Log in with phone" : "Log in with Google"}
          </button>
        </p>
      )}
      {google.error && (
        <p role="alert" className="text-[0.9rem] font-semibold text-danger">
          {google.error}
        </p>
      )}
    </AuthStep>
  );
}
