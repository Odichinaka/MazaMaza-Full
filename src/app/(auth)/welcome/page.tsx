"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthStep, PillButton } from "@/components/auth/auth-parts";
import { useStore } from "@/lib/store";

const input =
  "min-h-14 w-full rounded-xl border-2 border-transparent bg-surface-2 px-4 text-[1.05rem] font-semibold outline-none placeholder:font-normal placeholder:text-muted focus:border-brand focus:bg-surface";

export default function NamePage() {
  const router = useRouter();
  const s = useStore();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const ok = first.trim().length > 0 && last.trim().length > 0 && emailOk;

  useEffect(() => {
    if (!s.signedIn) router.replace("/signup");
  }, [s.signedIn, router]);

  const save = () => {
    if (!ok) return;
    s.setProfile({ name: `${first.trim()} ${last.trim()}`, email: email.trim().toLowerCase() });
    router.push("/welcome/role");
  };

  return (
    <AuthStep
      title="About you"
      footer={
        <PillButton disabled={!ok} onClick={save}>
          Continue
        </PillButton>
      }
    >
      <p className="text-[1.02rem] text-muted">Drivers see your first name when you book. We send receipts to your email.</p>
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
        <button type="submit" className="sr-only">
          Continue
        </button>
      </form>
    </AuthStep>
  );
}
