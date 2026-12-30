// Paystack, ported from the MBGN server (server/payments.js). Only /transaction/verify ever credits money:
// a webhook or a customer coming back from checkout is just a prompt to ask Paystack directly.
// There is no stand-in: without a PAYSTACK_SECRET_KEY nothing can be paid, and the public site needs a live one.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpError } from "./firebase-admin";

export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "REVERSED";

export interface ProviderResult {
  reference: string;
  status: PaymentStatus;
  amountPaid: number;
  currency: string;
  channel: string | null;
  providerRef: string | null;
}

export interface TransferAccount {
  accountNumber: string;
  accountName: string | null;
  bankName: string | null;
  expiresAt: string;
}

interface InitInput {
  reference: string;
  amount: number;
  description: string;
  customerEmail: string;
  redirectUrl: string;
  channels?: string[];
}

export interface Provider {
  name: "paystack";
  init(input: InitInput): Promise<{ checkoutUrl: string; providerRef: string | null }>;
  chargeTransfer(input: Omit<InitInput, "redirectUrl" | "channels"> & { expiresAt: string }): Promise<TransferAccount>;
  query(reference: string): Promise<ProviderResult>;
  /** Nigerian banks and their codes. */
  banks(): Promise<{ name: string; code: string; active: boolean }[]>;
  /** The name a bank has for an account number. */
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string } | { problem: "unknown" | "unavailable" }>;
  signatureValid(rawBody: string, signature: string | null): boolean;
}

const BASE_URL = "https://api.paystack.co";
const STATUSES: Record<string, PaymentStatus> = { success: "PAID", failed: "FAILED", reversed: "REVERSED" };

const emulated = () => !!process.env.FIRESTORE_EMULATOR_HOST || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";

/** The reason goes in the server log, for whoever runs the site. Drivers get plain words. */
function notSetUp(reason: string) {
  console.error(`Payments are off: ${reason}`);
  return new HttpError(503, "Wallet payments aren't switched on yet, so you can't top up right now. Nothing was charged.");
}

/** The secret key, checked. Throws when payments can't be real with the settings there are. */
export function paystackKey() {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
  if (!key) throw notSetUp("PAYSTACK_SECRET_KEY is missing.");
  if (!/^sk_(test|live)_/.test(key)) throw notSetUp("PAYSTACK_SECRET_KEY must be the secret key, not the public one: it starts with sk_live_ (or sk_test_ on your own computer).");
  // A test key accepts made-up cards, so on the public site it would hand out free wallet money.
  if (live() && !key.startsWith("sk_live_")) throw notSetUp("the public site needs a live Paystack key (sk_live_…).");
  return key;
}

const live = () => process.env.NODE_ENV === "production" && !emulated();

export function paymentConfig() {
  const secretKey = paystackKey();
  const paymentEmail = process.env.PAYMENT_EMAIL?.trim() ?? "";
  if (live() && !paymentEmail) throw notSetUp("PAYMENT_EMAIL must be set in production.");
  return { secretKey, paymentEmail: paymentEmail || "payments@example.com" };
}

export function createPaystack(secretKey: string): Provider {
  async function call<T>(pathname: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${BASE_URL}${pathname}`, {
      ...init,
      headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
    if (!res.ok || !body?.status) throw new Error(`Paystack ${pathname} failed: ${body?.message ?? res.status}`);
    return body.data as T;
  }

  return {
    name: "paystack",
    async init({ reference, amount, description, customerEmail, redirectUrl, channels }) {
      const data = await call<{ reference: string; authorization_url: string; access_code: string }>("/transaction/initialize", {
        method: "POST",
        body: JSON.stringify({
          email: customerEmail,
          amount: amount * 100,
          currency: "NGN",
          reference,
          callback_url: redirectUrl,
          ...(channels ? { channels } : {}),
          metadata: {
            cancel_action: `${redirectUrl}${redirectUrl.includes("?") ? "&" : "?"}cancelled=1`,
            custom_fields: [{ display_name: "Order", variable_name: "order", value: description }],
          },
        }),
      });
      if (data.reference !== reference) throw new Error("Paystack returned a different payment reference.");
      return { checkoutUrl: data.authorization_url, providerRef: data.access_code };
    },

    // Pay with Transfer: Paystack opens a bank account for this one payment, and the app shows it.
    async chargeTransfer({ reference, amount, description, customerEmail, expiresAt }) {
      const data = await call<{
        reference?: string;
        status?: string;
        account_number?: string;
        account_name?: string;
        account_expires_at?: string;
        bank?: { name?: string };
      }>("/charge", {
        method: "POST",
        body: JSON.stringify({
          email: customerEmail,
          amount: amount * 100,
          reference,
          bank_transfer: { account_expires_at: expiresAt },
          metadata: { custom_fields: [{ display_name: "Order", variable_name: "order", value: description }] },
        }),
      });
      if (!data?.account_number) throw new Error(`Paystack gave no account to pay into (${data?.status ?? "no status"}).`);
      if (data.reference && data.reference !== reference) throw new Error("Paystack returned a different payment reference.");
      const expiry = Date.parse(data.account_expires_at ?? "");
      return {
        accountNumber: String(data.account_number),
        accountName: data.account_name ?? null,
        bankName: data.bank?.name ?? null,
        expiresAt: Number.isNaN(expiry) ? expiresAt : new Date(expiry).toISOString(),
      };
    },

    async query(reference) {
      const data = await call<{ reference: string; status: string; amount: number; currency: string; channel?: string; id?: number }>(
        `/transaction/verify/${encodeURIComponent(reference)}`,
      );
      return {
        reference: data.reference,
        // "abandoned" only means nobody has finished this checkout yet, so it can still be paid.
        status: STATUSES[data.status] ?? "PENDING",
        amountPaid: Number(data.amount) / 100,
        currency: data.currency,
        channel: data.channel ?? null,
        providerRef: data.id == null ? null : String(data.id),
      };
    },

    async banks() {
      return call<{ name: string; code: string; active: boolean }[]>("/bank?country=nigeria&perPage=100");
    },

    async resolveAccount(accountNumber, bankCode) {
      const res = await fetch(`${BASE_URL}/bank/resolve?account_number=${accountNumber}&bank_code=${encodeURIComponent(bankCode)}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { status?: boolean; message?: string; code?: string; data?: { account_name?: string } } | null;
      if (res?.ok && body?.status && body.data?.account_name) return { accountName: body.data.account_name.trim().replace(/\s+/g, " ") };
      console.warn(`Paystack couldn't resolve an account (${res?.status ?? "no answer"}): ${body?.message ?? "no reason given"}`);
      // 400 and 422 are about the account itself, except Paystack's cap on real lookups with a test key.
      const theirs = res && [400, 404, 422].includes(res.status) && !/limit|test mode/i.test(body?.message ?? "");
      return { problem: theirs ? "unknown" : "unavailable" };
    },

    // A webhook is only ever a prompt to query() Paystack directly.
    signatureValid(rawBody, signature) {
      if (!signature) return false;
      const a = Buffer.from(createHmac("sha512", secretKey).update(rawBody).digest("hex"));
      const b = Buffer.from(String(signature));
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}

export const currentProvider = (): Provider => createPaystack(paystackKey());

// Long and random: holding this reference is what lets someone check the payment.
export const newReference = () => `MZ-${Date.now().toString(36).toUpperCase()}-${randomBytes(12).toString("hex").toUpperCase()}`;

/** Paystack needs an email for every payment. Plus-addressing keeps each payment's receipt traceable. */
export function checkoutEmail(own: string | null | undefined, paymentEmail: string, reference: string) {
  if (own && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(own)) return own;
  const [name, domain] = paymentEmail.split("@");
  return `${name}+${reference.toLowerCase()}@${domain}`;
}
