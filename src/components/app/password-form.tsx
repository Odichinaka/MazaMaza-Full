"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/controls";
import { CLOUD, PASSWORD_MARKER } from "@/lib/firebase/env";
import { canHash, checkPassword, hashPassword, MIN_PASSWORD } from "@/lib/password";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import type { Side } from "@/lib/types";

/** Set, change or remove the optional password. Logging in with it uses the account's email. */
export function PasswordForm({ audience, profileHref }: { audience: Side; profileHref: string }) {
  const email = useStore((s) => s.customer.email);
  const stored = useStore((s) => s.customer.password);
  const setPassword = useStore((s) => s.setPassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);

  if (!email) {
    return (
      <div className="grid gap-3 rounded-2xl border-[1.5px] border-line bg-surface p-4">
        <p className="font-bold">Add your email first</p>
        <p className="text-[0.9rem] text-muted">You log in with your email and password, so your account needs an email before you set one.</p>
        <Link href={profileHref} className="font-bold text-brand">
          Add email in Profile
        </Link>
      </div>
    );
  }
  if (!CLOUD && !canHash()) {
    return <p className="rounded-xl bg-lost-bg px-3 py-2 text-[0.88rem] text-lost">Passwords can only be set on a secure (https) page. Open Maza-Maza from its normal address and try again.</p>;
  }

  const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
  const mismatch = again.length > 0 && again !== next;
  const ok = next.length >= MIN_PASSWORD && again === next && (!stored || current.length > 0);

  /** Cloud mode: Firebase holds the password, linked to this phone account (lib/firebase/auth.ts). */
  const cloud = async (work: (auth: typeof import("@/lib/firebase/auth")) => Promise<void>, done: string) => {
    try {
      await work(await import("@/lib/firebase/auth"));
      setCurrent("");
      setNext("");
      setAgain("");
      toast(audience, done);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong. Try again.";
      if (message === "That's not your current password.") setWrong(true);
      else toast(audience, message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setWrong(false);
    if (CLOUD) {
      return cloud(async (auth) => {
        await auth.savePassword(email, next, stored ? current : undefined);
        setPassword(PASSWORD_MARKER);
      }, stored ? "Password changed." : "Password set. You can now log in with your email and password.");
    }
    try {
      if (stored && !(await checkPassword(current, stored))) {
        setWrong(true);
        return;
      }
      setPassword(await hashPassword(next));
      setCurrent("");
      setNext("");
      setAgain("");
      toast(audience, stored ? "Password changed." : "Password set. You can now log in with your email and password.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!stored || busy) return;
    setBusy(true);
    setWrong(false);
    if (CLOUD) {
      return cloud(async (auth) => {
        await auth.removePassword(current);
        setPassword(null);
      }, "Password removed. You'll log in with a code to your phone.");
    }
    try {
      if (!(await checkPassword(current, stored))) {
        setWrong(true);
        return;
      }
      setPassword(null);
      setCurrent("");
      toast(audience, "Password removed. You'll log in with a code to your phone.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-[0.9rem] text-muted">
        {stored ? "You can log in with a code to your phone, or with " : "Optional. You can always log in with a code to your phone. A password lets you also log in with "}
        <b className="text-ink">{email}</b>.
      </p>
      {/* Lets password managers save the password against the email used to log in. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      {stored && (
        <Field
          id="current-password"
          type={show ? "text" : "password"}
          label="Current password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
            setWrong(false);
          }}
          error={wrong ? "That's not your current password." : undefined}
        />
      )}
      <Field
        id="new-password"
        type={show ? "text" : "password"}
        label={stored ? "New password" : "Password"}
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        hint={`At least ${MIN_PASSWORD} characters.`}
        error={tooShort ? `Use at least ${MIN_PASSWORD} characters.` : undefined}
      />
      <Field
        id="confirm-password"
        type={show ? "text" : "password"}
        label="Type it again"
        autoComplete="new-password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        error={mismatch ? "The passwords don't match." : undefined}
      />
      <label className="flex items-center gap-2 text-[0.9rem] font-semibold">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-[var(--ink)]" />
        Show passwords
      </label>
      <Button type="submit" size="lg" block disabled={!ok || busy}>
        {busy ? "Saving…" : stored ? "Change password" : "Set password"}
      </Button>
      {stored && (
        <div className="grid gap-1">
          <button type="button" onClick={() => void remove()} disabled={!current || busy} className="justify-self-start py-2 font-bold text-danger disabled:opacity-40">
            Remove password
          </button>
          <p className="text-[0.8rem] text-muted">To remove it, type your current password above first.</p>
        </div>
      )}
    </form>
  );
}
