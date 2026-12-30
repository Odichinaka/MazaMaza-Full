"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthStep, PillButton } from "@/components/auth/auth-parts";
import { pathAfterSignIn } from "@/components/auth/flows";
import { useStore } from "@/lib/store";

const input =
  "min-h-14 w-full rounded-xl border-2 border-transparent bg-surface-2 px-4 text-[1.05rem] font-semibold outline-none placeholder:font-normal placeholder:text-muted focus:border-brand focus:bg-surface";

/** Email and password, for people who set a password in their profile. Everyone else logs in with a phone code. */
export default function PasswordLoginPage() {
  const router = useRouter();
  const signIn = useStore((s) => s.signIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length > 0;

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setProblem("");
    // Firebase checks the email and password, then the account loads like a phone log in.
    try {
      const [{ signInWithPassword }, { loadAccount }] = await Promise.all([import("@/lib/firebase/auth"), import("@/lib/firebase/sync")]);
      const user = await signInWithPassword(email, password);
      await loadAccount(user);
      const { customer, locationAsked } = useStore.getState();
      signIn(customer.phone);
      router.push(pathAfterSignIn("login", { named: !!customer.profile.name, locationAsked }));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };

  return (
    <AuthStep
      title="Log in with password"
      back="/login"
      footer={
        <PillButton disabled={!ok || busy} onClick={() => void submit()}>
          {busy ? "Checking…" : "Log in"}
        </PillButton>
      }
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoFocus
          placeholder="Email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
                  }}
          className={input}
        />
        <div className="relative">
          <label htmlFor="password" className="sr-only">
            Password
          </label>
          <input
            id="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
                      }}
            className={`${input} pr-14`}
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink"
          >
            {show ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
          </button>
        </div>
        <button type="submit" className="sr-only">
          Log in
        </button>
      </form>
      {problem && (
        <p className="text-[0.92rem] font-semibold text-danger" role="alert">
          {problem}
        </p>
      )}
      <Link href="/login/phone" className="justify-self-start text-[0.98rem] font-semibold text-brand">
        Forgot password? Log in with a code instead
      </Link>
    </AuthStep>
  );
}
