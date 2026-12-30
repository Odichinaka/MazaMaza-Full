// A driver's bank account, where passengers send transfers. The name comes from the bank itself, through Paystack,
// so nobody can put a wrong number (or somebody else's account) in front of the people paying them.
// Only the server writes the account to the driver's record.

import { createPaystack, paystackKey } from "./paystack";
import { COL, type DriverDoc } from "../firebase/model";
import type { Payout } from "../types";
import { adminDb, HttpError } from "./firebase-admin";

export interface Bank {
  name: string;
  code: string;
}

const HOUR = 3_600_000;
const CHECKS_PER_HOUR = 12;
const OFFLINE = "We can't check bank accounts right now, so we can't save one yet. Passengers can pay you in cash until then.";

let banks: { at: number; list: Bank[] } | null = null;

function paystack() {
  let key = "";
  try {
    key = paystackKey();
  } catch {
    throw new HttpError(503, OFFLINE); // paystackKey has logged why
  }
  return createPaystack(key);
}

/** Every Nigerian bank Paystack can check, by name. Kept for a day. */
export async function listBanks(): Promise<Bank[]> {
  if (banks && Date.now() - banks.at < 24 * HOUR) return banks.list;
  const all = await paystack()
    .banks()
    .catch((err) => {
      console.error("Couldn't load the bank list:", err instanceof Error ? err.message : err);
      throw new HttpError(503, OFFLINE);
    });
  // With a test key Paystack answers for its own test bank, but only looks up 3 real accounts a day. The public site refuses test keys.
  if (paystackKey().startsWith("sk_test_")) all.push({ name: "Test Bank", code: "001", active: true });
  // Paystack lists a few banks twice.
  const list = [...new Map(all.filter((b) => b.active && b.code).map((b) => [`${b.name}|${b.code}`, { name: b.name, code: b.code }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  banks = { at: Date.now(), list };
  return list;
}

/** Looking up names is free, so this keeps anyone from fishing for them: a few checks an hour each. */
async function countCheck(uid: string) {
  const ref = adminDb().collection("payoutChecks").doc(uid);
  await adminDb().runTransaction(async (tx) => {
    const now = Date.now();
    const recent = (((await tx.get(ref)).data()?.at ?? []) as number[]).filter((t) => now - t < HOUR);
    if (recent.length >= CHECKS_PER_HOUR) throw new HttpError(429, "That's a lot of checks. Try again in an hour.");
    tx.set(ref, { at: [...recent, now] });
  });
}

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2);

/** The names share a word, whatever order the bank keeps them in. */
export const sameOwner = (a: string, b: string) => {
  const mine = new Set(words(a));
  return words(b).some((w) => mine.has(w));
};

/** Asks the bank whose account this is and, with `save`, puts it on the driver's record. */
export async function checkPayout(uid: string, bankCode: unknown, accountNumber: unknown, save: boolean): Promise<Payout> {
  if (typeof accountNumber !== "string" || !/^\d{10}$/.test(accountNumber)) throw new HttpError(400, "An account number has 10 digits.");
  const bank = (await listBanks()).find((b) => b.code === bankCode);
  if (!bank) throw new HttpError(400, "Choose your bank from the list.");
  const ref = adminDb().collection(COL.drivers).doc(uid);
  const driver = (await ref.get()).data() as DriverDoc | undefined;
  if (!driver) throw new HttpError(403, "Apply to drive first. This account is for your fares.");
  await countCheck(uid);
  const found = await paystack().resolveAccount(accountNumber, bank.code);
  if ("problem" in found) {
    if (found.problem === "unknown") throw new HttpError(404, `${bank.name} doesn't know that account number. Check the number and the bank.`);
    throw new HttpError(503, "We couldn't reach your bank to check that account. Try again in a few minutes.");
  }
  if (!sameOwner(driver.name, found.accountName)) {
    // Doesn't say whose it is: that's not for a stranger to know.
    throw new HttpError(409, `${bank.name} has a different name for that account. Fares have to go to an account in your own name, ${driver.name}.`);
  }
  const payout: Payout = { bank: bank.name, bankCode: bank.code, accountNumber, accountName: found.accountName, checkedAt: Date.now() };
  if (save) await ref.update({ payout, updatedAt: Date.now() });
  return payout;
}
