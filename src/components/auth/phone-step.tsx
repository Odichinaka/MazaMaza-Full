"use client";

import { ChevronDown, MessageSquareText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { CLOUD, RECAPTCHA_ID, SMS_PROVIDER } from "@/lib/firebase/env";
import { AuthStep, DEV_CODE_KEY, NigeriaFlag, PHONE_KEY, PillButton, removeSession, WhatsAppIcon, writeSession } from "./auth-parts";
import { FLOWS, type AuthIntent } from "./flows";

/** Accepts 0803 000 0000, 803 000 0000 or +234 803 000 0000 and returns the 10 digits after +234. */
const localDigits = (v: string) => v.replace(/\D/g, "").replace(/^234/, "").replace(/^0/, "").slice(0, 10);
const pretty = (d: string) => [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" ");

export function PhoneStep({ intent }: { intent: AuthIntent }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [learn, setLearn] = useState(false);
  const [country, setCountry] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const digits = localDigits(value);
  const ok = digits.length === 10 && /^[789]/.test(digits);
  const flow = FLOWS[intent];

  const submit = async () => {
    if (!ok || sending) return;
    const phone = `+234 ${pretty(digits)}`;
    if (CLOUD) {
      // Firebase or our server (BulkSMSNigeria) texts the code. Without an SMS key (development) the server hands it back.
      setSending(true);
      setError("");
      try {
        const { sendCode } = await import("@/lib/firebase/auth");
        const { devCode } = await sendCode(phone);
        if (devCode) writeSession(DEV_CODE_KEY, devCode);
        else removeSession(DEV_CODE_KEY);
      } catch (err) {
        setError(err instanceof Error ? err.message : "We couldn't send your code. Try again.");
        setSending(false);
        return;
      }
    }
    writeSession(PHONE_KEY, phone);
    router.push(flow.verify);
  };

  return (
    <AuthStep
      title="Enter your number"
      back={flow.start}
      footer={
        <PillButton disabled={!ok || sending} onClick={() => void submit()}>
          {sending ? "Sending code…" : "Continue"}
        </PillButton>
      }
    >
      <p className="flex items-start gap-3 text-[1.02rem] leading-snug text-muted">
        {CLOUD ? <MessageSquareText size={24} className="flex-none text-brand" aria-hidden /> : <WhatsAppIcon size={24} />}
        <span>
          {CLOUD ? "We'll text a code to this number." : "We'll send a code to your WhatsApp."}{" "}
          <button type="button" onClick={() => setLearn(true)} className="font-semibold text-brand">
            Learn more
          </button>
        </span>
      </p>
      <form
        className="grid grid-cols-[auto_minmax(0,1fr)] gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <button type="button" onClick={() => setCountry(true)} className="flex min-h-14 items-center gap-2.5 rounded-xl bg-surface-2 px-4 text-[1.05rem]" aria-label="Country code: Nigeria +234">
          <NigeriaFlag />
          +234
          <ChevronDown size={18} className="text-muted" aria-hidden />
        </button>
        <label htmlFor="phone" className="sr-only">
          Phone number
        </label>
        <input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          autoFocus
          value={pretty(digits)}
          onChange={(e) => setValue(e.target.value)}
          placeholder="803 000 0000"
          className="tabular min-h-14 min-w-0 rounded-xl border-2 border-brand bg-surface px-4 text-[1.1rem] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
        />
      </form>
      {digits.length === 10 && !ok && <p className="text-[0.88rem] font-semibold text-danger">Nigerian mobile numbers start with 7, 8 or 9 after +234.</p>}
      {error && (
        <p role="alert" className="text-[0.88rem] font-semibold text-danger">
          {error}
        </p>
      )}
      {/* Firebase's invisible "not a robot" check attaches here when it sends the code. */}
      {CLOUD && SMS_PROVIDER === "firebase" && <div id={RECAPTCHA_ID} />}

      <Sheet open={learn} onClose={() => setLearn(false)} title={CLOUD ? "About your code" : "Why WhatsApp?"}>
        <p className="text-[0.95rem]">
          {CLOUD
            ? "We text a 6-digit code to check this number is yours. You log in with it every time, so there's no password to remember. We only use your number for your account and your trips."
            : "WhatsApp codes arrive faster than SMS and don't depend on network DND settings. We only use it to send your code. If WhatsApp isn't on this number, we'll send an SMS instead."}
        </p>
      </Sheet>
      <Sheet open={country} onClose={() => setCountry(false)} title="Country">
        <button type="button" onClick={() => setCountry(false)} className="flex items-center gap-3 rounded-xl bg-brand-soft p-3 text-left font-semibold">
          <NigeriaFlag /> Nigeria <span className="ml-auto text-muted">+234</span>
        </button>
        <p className="text-[0.86rem] text-muted">Maza-Maza is available in Nigeria. More countries soon.</p>
      </Sheet>
    </AuthStep>
  );
}
