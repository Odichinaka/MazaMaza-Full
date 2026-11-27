// Paystack, ported from the MBGN server (server/payments.js). Only /transaction/verify ever credits money:
// a webhook or a customer coming back from checkout is just a prompt to ask Paystack directly.
// With no PAYSTACK_SECRET_KEY the simulator stands in (refused in production).

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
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
  name: "paystack" | "simulator";
  init(input: InitInput): Promise<{ checkoutUrl: string; providerRef: string | null }>;
  chargeTransfer(input: Omit<InitInput, "redirectUrl" | "channels"> & { expiresAt: string }): Promise<TransferAccount>;
  /** For the simulator, `simPaidAt` comes from the payment record. */
  query(reference: string, simPaidAt?: number, amount?: number): Promise<ProviderResult>;
  signatureValid(rawBody: string, signature: string | null): boolean;
}

const BASE_URL = "https://api.paystack.co";
const STATUSES: Record<string, PaymentStatus> = { success: "PAID", failed: "FAILED", reversed: "REVERSED" };

const emulated = () => !!process.env.FIRESTORE_EMULATOR_HOST || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";

/** Checks the Paystack settings the same way MBGN's config.js does, and says which provider to use. */
export function paymentConfig() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
  const production = process.env.NODE_ENV === "production" && !emulated();
  if (secretKey && !/^sk_(test|live)_/.test(secretKey)) {
    throw new HttpError(500, "PAYSTACK_SECRET_KEY must start with sk_test_ or sk_live_.");
  }
  if (production && !secretKey) throw new HttpError(503, "Payments aren't set up yet (PAYSTACK_SECRET_KEY is missing).");
  if (production && !secretKey.startsWith("sk_live_") && process.env.PAYSTACK_ALLOW_TEST_IN_PRODUCTION !== "1") {
    throw new HttpError(503, "Production needs a live Paystack key (sk_live_…).");
  }
  const paymentEmail = process.env.PAYMENT_EMAIL?.trim() ?? "";
  if (production && !paymentEmail) throw new HttpError(503, "PAYMENT_EMAIL must be set in production.");
  return { secretKey, production, paymentEmail: paymentEmail || "payments@example.com" };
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

    // A webhook is only ever a prompt to query() Paystack directly.
    signatureValid(rawBody, signature) {
      if (!signature) return false;
      const a = Buffer.from(createHmac("sha512", secretKey).update(rawBody).digest("hex"));
      const b = Buffer.from(String(signature));
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}

/** Stand-in used until a Paystack key is set. Its "paid" mark lives on the payment record (simPaidAt). */
export function createSimulator(): Provider {
  return {
    name: "simulator",
    async init({ reference }) {
      return { checkoutUrl: `/pay/sim/${reference}`, providerRef: `SIM-${reference}` };
    },
    async chargeTransfer({ reference, expiresAt }) {
      const accountNumber = String(createHash("sha256").update(reference).digest().readUInt32BE(0)).padStart(10, "0").slice(0, 10);
      return { accountNumber, accountName: "MAZA-MAZA TEST", bankName: "Test bank, no real money", expiresAt };
    },
    async query(reference, simPaidAt, amount = 0) {
      return {
        reference,
        status: simPaidAt ? "PAID" : "PENDING",
        amountPaid: simPaidAt ? amount : 0,
        currency: "NGN",
        channel: "simulated",
        providerRef: `SIM-${reference}`,
      };
    },
    signatureValid: () => false,
  };
}

/** The provider for new payments: Paystack when a key is set, otherwise the simulator. */
export function currentProvider(): Provider {
  const { secretKey } = paymentConfig();
  return secretKey ? createPaystack(secretKey) : createSimulator();
}

/** The provider a payment was started with, so simulator payments still settle after a key is added. */
export function providerNamed(name: "paystack" | "simulator"): Provider {
  const { secretKey, production } = paymentConfig();
  if (name === "simulator") {
    if (production) throw new HttpError(409, "Simulated payments can't be settled in production.");
    return createSimulator();
  }
  if (!secretKey) throw new HttpError(503, "PAYSTACK_SECRET_KEY is missing, so this Paystack payment can't be checked.");
  return createPaystack(secretKey);
}

// Long and random: holding this reference is what lets someone check the payment.
export const newReference = () => `MZ-${Date.now().toString(36).toUpperCase()}-${randomBytes(12).toString("hex").toUpperCase()}`;

/** Paystack needs an email for every payment. Plus-addressing keeps each payment's receipt traceable. */
export function checkoutEmail(own: string | null | undefined, paymentEmail: string, reference: string) {
  if (own && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(own)) return own;
  const [name, domain] = paymentEmail.split("@");
  return `${name}+${reference.toLowerCase()}@${domain}`;
}
