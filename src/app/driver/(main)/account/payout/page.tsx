"use client";

import { CircleCheck, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/app/layout-parts";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import type { Payout } from "@/lib/types";

type Banks = { name: string; code: string }[];
type Answer = { for: string; name?: string; problem?: string };

const words = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
const load = () => import("@/lib/firebase/actions");

/** Where passengers send transfers. The bank itself says whose account it is, before it can be saved. */
export default function PayoutPage() {
  const s = useStore();
  const router = useRouter();
  const current: Payout | undefined = s.driver.profile.payout;
  const [banks, setBanks] = useState<Banks | null>(null);
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [number, setNumber] = useState(current?.accountNumber ?? "");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [saving, setSaving] = useState(false);
  // Accounts saved before the bank was asked have no code, so their bank is found by name.
  const code = picked ?? banks?.find((b) => (current?.bankCode ? b.code === current.bankCode : b.name === current?.bank))?.code ?? "";
  const complete = !!code && number.length === 10;
  const key = `${code}|${number}`;
  const unchanged = !!current?.checkedAt && current.bankCode === code && current.accountNumber === number;

  const getBanks = useCallback(
    () =>
      load()
        .then((a) => a.listBanks())
        .then(
          (r) => {
            setProblem("");
            setBanks(r.banks);
          },
          (err) => setProblem(words(err)),
        ),
    [],
  );
  useEffect(() => void getBanks(), [getBanks]);

  // Ask the bank once there's a bank and all 10 digits.
  useEffect(() => {
    if (!complete || unchanged || answer?.for === key) return;
    let alive = true;
    const timer = setTimeout(() => {
      load()
        .then((a) => a.checkPayout(code, number))
        .then(
          (r) => alive && setAnswer({ for: key, name: r.payout.accountName }),
          (err) => alive && setAnswer({ for: key, problem: words(err) }),
        );
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [complete, unchanged, answer, key, code, number]);

  const said = answer?.for === key ? answer : null;
  const name = unchanged ? current.accountName : said?.name;

  const save = async () => {
    if (!complete || !name || unchanged || saving) return;
    setSaving(true);
    try {
      const { payout } = await (await load()).checkPayout(code, number, true);
      s.setPayout(payout);
      toast("driver", "Bank account saved.");
      router.push("/driver/account");
    } catch (err) {
      setAnswer({ for: key, problem: words(err) });
      setSaving(false);
    }
  };

  return (
    <Page>
      <PageHeader title="Bank account" back="/driver/account" />
      <p className="text-muted">Customers who pay by transfer send money straight to this account. Maza-Maza never holds your fares.</p>
      {current && !current.checkedAt && (
        <p className="rounded-xl bg-counter-bg px-3 py-3 text-[0.9rem] text-counter">
          Your {current.bank} account hasn&apos;t been checked with the bank yet. Check it below and save it again.
        </p>
      )}
      {problem ? (
        <div className="grid gap-3 rounded-xl bg-lost-bg px-3 py-3 text-[0.9rem] text-lost" role="alert">
          {problem}
          <button type="button" onClick={() => void getBanks()} className="justify-self-start font-bold underline">
            Try again
          </button>
        </div>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-1.5">
            <label htmlFor="bank" className="text-[0.85rem] font-bold">
              Bank
            </label>
            <select id="bank" value={code} disabled={!banks} onChange={(e) => setPicked(e.target.value)} className="min-h-12 min-w-0 rounded-xl border-[1.5px] border-line bg-surface px-3 font-semibold">
              <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
              {banks?.map((b) => (
                <option key={`${b.code}${b.name}`} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="acct" className="text-[0.85rem] font-bold">
              Account number
            </label>
            <input
              id="acct"
              inputMode="numeric"
              autoComplete="off"
              value={number}
              onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="10-digit NUBAN"
              className="tabular min-h-12 rounded-xl border-[1.5px] border-line bg-surface px-3 font-mono text-[1.05rem] font-semibold tracking-wide outline-none focus:border-brand"
            />
          </div>
          {complete && (
            <div className={`flex items-center gap-2.5 rounded-xl px-3 py-3 text-[0.9rem] ${said?.problem ? "bg-lost-bg text-lost" : "bg-surface-2"}`} aria-live="polite">
              {name ? (
                <>
                  <CircleCheck size={18} className="flex-none text-accept" aria-hidden />
                  <span>
                    <b>{name}</b>
                    <small className="block text-muted">This is the name your bank has.</small>
                  </span>
                </>
              ) : said?.problem ? (
                <span className="grid gap-1.5">
                  {said.problem}
                  <button type="button" onClick={() => setAnswer(null)} className="justify-self-start font-bold underline">
                    Check again
                  </button>
                </span>
              ) : (
                <>
                  <LoaderCircle size={18} className="animate-spin" aria-hidden /> Asking your bank…
                </>
              )}
            </div>
          )}
          <Button type="submit" size="lg" block disabled={!complete || !name || unchanged || saving}>
            {saving ? "Saving…" : unchanged ? "Saved" : "Save bank account"}
          </Button>
        </form>
      )}
    </Page>
  );
}
