"use client";

import { ChevronRight, KeyRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/controls";
import { Avatar } from "@/components/ui/display";
import { CLOUD, SMS_PROVIDER } from "@/lib/firebase/env";
import { fullPhone, isMobile, localDigits, spacedDigits } from "@/lib/phone";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import type { Side } from "@/lib/types";
import { GoogleRow, useLoginMethods, VerifyPhoneSheet } from "./login-methods";

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/** Name, email, phone and ways to log in. Drivers' names come from their approved application, so they can't edit them here. */
export function ProfileForm({ audience }: { audience: Side }) {
  const s = useStore();
  const passwordHref = usePathname().startsWith("/driver") ? "/driver/account/password" : "/account/password";
  const [first, ...rest] = s.customer.profile.name.split(" ");
  const [firstName, setFirst] = useState(first ?? "");
  const [lastName, setLast] = useState(rest.join(" "));
  const [email, setEmail] = useState(s.customer.email);
  const [current, setCurrent] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const { methods, refresh } = useLoginMethods();
  const [digits, setDigits] = useState(() => localDigits(s.customer.phone));
  const [verifying, setVerifying] = useState(false);
  // Someone who joined with Google can change their number until a code has checked it. After that it's a login.
  const phoneOpen = !!methods && !methods.phone;
  const phone = phoneOpen && isMobile(digits) ? fullPhone(digits) : s.customer.phone;
  const driverName = s.driver.profile.name;
  const locked = audience === "driver";
  const nextEmail = email.trim().toLowerCase();
  // Cloud mode: the password is linked to the email in Firebase, so moving it needs the password.
  const needsPassword = CLOUD && !!s.customer.password && nextEmail !== s.customer.email;
  const ok = (locked ? emailOk(email) : firstName.trim().length > 0 && lastName.trim().length > 0 && emailOk(email)) && (!needsPassword || current.length > 0) && (!phoneOpen || isMobile(digits));

  const save = async () => {
    if (!ok || busy) return;
    const name = locked ? s.customer.profile.name : `${firstName.trim()} ${lastName.trim()}`;
    if (!needsPassword) {
      s.setProfile({ name, email: nextEmail, phone });
      toast(audience, "Profile saved.");
      return;
    }
    setBusy(true);
    setWrong(false);
    try {
      const { changeLoginEmail } = await import("@/lib/firebase/auth");
      const sent = await changeLoginEmail(nextEmail, current);
      s.setProfile({ name, email: nextEmail, phone });
      setCurrent("");
      toast(audience, sent ? `Profile saved. We sent a link to ${nextEmail}: open it to log in with this email and your password.` : "Profile saved.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong. Try again.";
      if (message === "That's not your current password.") setWrong(true);
      else toast(audience, message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center gap-3">
          <Avatar name={locked ? driverName : `${firstName} ${lastName}`} size="lg" />
          <p className="text-[0.86rem] text-muted">
            {locked ? "Customers see your first name, photo and rating." : "Drivers see your first name and rating."}
          </p>
        </div>
        {locked ? (
          <div className="grid gap-1.5">
            <p className="text-[0.85rem] font-bold">Name</p>
            <p className="min-h-11 rounded-xl bg-surface-2 px-3 py-2.5 font-semibold">{driverName}</p>
            <p className="text-[0.78rem] text-muted">This matches your ID. Contact support to change it.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="first-name" label="First name" value={firstName} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" />
            <Field id="last-name" label="Last name" value={lastName} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
          </div>
        )}
        <Field
          id="email"
          type="email"
          label="Email"
          hint={s.customer.password ? "Receipts go here. You also log in with it and your password." : "We send receipts here."}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          error={!email.trim() ? "Add your email so we can send receipts." : emailOk(email) ? undefined : "Enter a valid email address."}
        />
        {needsPassword && (
          <Field
            id="current-password"
            type="password"
            label="Current password"
            autoComplete="current-password"
            hint="You log in with your email and password, so changing the email needs your password."
            value={current}
            onChange={(e) => {
              setCurrent(e.target.value);
              setWrong(false);
            }}
            error={wrong ? "That's not your current password." : undefined}
          />
        )}
        {phoneOpen ? (
          <div className="grid gap-2">
            <Field
              id="phone"
              type="tel"
              inputMode="tel"
              label="Phone number"
              hint="So our team can reach you if you need help on a trip."
              placeholder="803 000 0000"
              value={spacedDigits(digits)}
              onChange={(e) => setDigits(localDigits(e.target.value))}
              autoComplete="tel-national"
              error={digits.length === 10 && !isMobile(digits) ? "Nigerian mobile numbers start with 7, 8 or 9 after +234." : undefined}
            />
            {isMobile(digits) && SMS_PROVIDER === "bulksms" && (
              <button type="button" onClick={() => setVerifying(true)} className="justify-self-start text-[0.88rem] font-semibold text-brand">
                Verify it to log in with your phone too
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-1.5">
            <p className="text-[0.85rem] font-bold">Phone number</p>
            <p className="tabular min-h-11 rounded-xl bg-surface-2 px-3 py-2.5 font-semibold">{s.customer.phone}</p>
            <p className="text-[0.78rem] text-muted">You log in with a code to this number. Contact support to change it.</p>
          </div>
        )}
        {methods && <GoogleRow audience={audience} methods={methods} onChange={refresh} />}
        <Link href={passwordHref} className="flex items-center gap-3 rounded-xl border-[1.5px] border-line px-3 py-2.5 hover:border-ink">
          <KeyRound size={20} className="flex-none text-brand" aria-hidden />
          <span className="min-w-0 flex-1">
            <b className="block text-[0.92rem]">Password</b>
            <small className="block text-[0.78rem] text-muted">{s.customer.password ? "Set. You can also log in with email and password." : "Not set. Optional, to log in with email and password."}</small>
          </span>
          <ChevronRight size={18} className="flex-none text-muted" aria-hidden />
        </Link>
        <Button type="submit" size="lg" block disabled={!ok || busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </form>
      {verifying && (
        <VerifyPhoneSheet
          open
          phone={phone}
          onClose={() => setVerifying(false)}
          onDone={async () => {
            s.setProfile({ name: s.customer.profile.name, phone });
            await refresh();
            setVerifying(false);
            toast(audience, "Number verified. You can log in with it now.");
          }}
        />
      )}
    </>
  );
}
