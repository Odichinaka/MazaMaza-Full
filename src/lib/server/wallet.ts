// Server-only business rules: wallet top-ups (Paystack), day tickets bought from the wallet, and accepting a
// driver's bid. Each runs in a Firestore transaction so money and matches can't be counted twice.

import { randomInt } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { DEFAULT_SETTINGS, MIN_TOP_UP } from "../config";
import { lagosDate, naira } from "../format";
import { fareSettings, nextJobPrice } from "../pricing";
import type { DayTicket, Settings, TopUpMethod, Trip } from "../types";
import {
  COL,
  SETTINGS_DOC,
  type BidDoc,
  type DriverDoc,
  type PaymentDoc,
  type RequestDoc,
  type TripDoc,
  type UserDoc,
  type WalletEntryDoc,
} from "../firebase/model";
import { adminDb, HttpError } from "./firebase-admin";
import { walletCreditPush } from "./push-events";
import { checkoutEmail, currentProvider, newReference, paymentConfig, providerNamed, type TransferAccount } from "./paystack";

export const MAX_TOP_UP = 500_000;
const TRANSFER_MINUTES = 30;
const CHANNELS: Record<Exclude<TopUpMethod, "transfer">, string[]> = { card: ["card"], ussd: ["ussd"] };
const METHOD_WORDS: Record<TopUpMethod, string> = { card: "card", transfer: "bank transfer", ussd: "USSD" };

export async function getSettings(): Promise<Settings> {
  const snap = await adminDb().collection(COL.config).doc(SETTINGS_DOC).get();
  return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<Settings> | undefined) };
}

/* ---------- Top-ups ---------- */

export interface TopUpStart {
  reference: string;
  amount: number;
  provider: "paystack" | "simulator";
  checkoutUrl?: string;
  transfer?: TransferAccount;
}

export async function startTopUp(uid: string, amount: number, method: TopUpMethod, origin: string): Promise<TopUpStart> {
  if (!Number.isInteger(amount) || amount < MIN_TOP_UP || amount > MAX_TOP_UP) {
    throw new HttpError(400, `Top up between ${naira(MIN_TOP_UP)} and ${naira(MAX_TOP_UP)}.`);
  }
  if (!["card", "transfer", "ussd"].includes(method)) throw new HttpError(400, "Choose card, bank transfer or USSD.");
  const db = adminDb();
  const driver = await db.collection(COL.drivers).doc(uid).get();
  if (!driver.exists) throw new HttpError(403, "Apply to drive first. The wallet is for day tickets.");
  const user = (await db.collection(COL.users).doc(uid).get()).data() as UserDoc | undefined;

  const { paymentEmail } = paymentConfig();
  const provider = currentProvider();
  let reference = newReference();
  const now = Date.now();
  const description = `Maza-Maza wallet top-up, ${naira(amount)}`;
  const record = (ref: string): PaymentDoc => ({ reference: ref, uid, amount, method, provider: provider.name, status: "PENDING", createdAt: now, updatedAt: now });
  await db.collection(COL.payments).doc(reference).set(record(reference));

  if (method === "transfer") {
    try {
      const expiresAt = new Date(now + TRANSFER_MINUTES * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
      const transfer = await provider.chargeTransfer({ reference, amount, description, customerEmail: checkoutEmail(user?.email, paymentEmail, reference), expiresAt });
      await db.collection(COL.payments).doc(reference).update({ transfer, updatedAt: Date.now() });
      return { reference, amount, provider: provider.name, transfer };
    } catch (err) {
      // Pay with Transfer is off on the Paystack account, or Paystack had a moment. Its own checkout can
      // still take a transfer. Paystack keeps the failed attempt's reference, so start a new one.
      console.error("Could not open a transfer account, sending to checkout instead:", err instanceof Error ? err.message : err);
      await db.collection(COL.payments).doc(reference).update({ status: "FAILED", note: "Transfer account failed; moved to checkout", updatedAt: Date.now() });
      reference = newReference();
      await db.collection(COL.payments).doc(reference).set(record(reference));
    }
  }

  try {
    const { checkoutUrl, providerRef } = await provider.init({
      reference,
      amount,
      description,
      customerEmail: checkoutEmail(user?.email, paymentEmail, reference),
      redirectUrl: `${origin}/driver/wallet`,
      channels: method === "transfer" ? ["bank_transfer"] : CHANNELS[method],
    });
    await db.collection(COL.payments).doc(reference).update({ providerRef, updatedAt: Date.now() });
    return { reference, amount, provider: provider.name, checkoutUrl };
  } catch (err) {
    console.error("Could not start payment:", err instanceof Error ? err.message : err);
    await db.collection(COL.payments).doc(reference).update({ status: "FAILED", updatedAt: Date.now() });
    throw new HttpError(502, "Paystack couldn't start this payment. Try again.");
  }
}

/**
 * Asks the provider whether a payment went through and, if it did in full, credits the wallet once.
 * Safe to call any number of times, from the return page, the webhook or the reconcile job.
 */
export async function settlePayment(reference: string): Promise<PaymentDoc> {
  const db = adminDb();
  const ref = db.collection(COL.payments).doc(reference);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "We can't find that payment.");
  const payment = snap.data() as PaymentDoc & { simPaidAt?: number };
  if (payment.status !== "PENDING") return payment;

  const result = await providerNamed(payment.provider).query(reference, payment.simPaidAt, payment.amount);
  const now = Date.now();
  if (result.reference && result.reference !== reference) {
    await ref.update({ status: "REVIEW", note: `Provider answered ${reference} with ${result.reference}.`, updatedAt: now });
    return { ...payment, status: "REVIEW" };
  }
  if (result.status === "PAID") {
    if (result.currency !== "NGN" || !(result.amountPaid >= payment.amount)) {
      await ref.update({
        status: "REVIEW",
        amountPaid: result.amountPaid,
        note: `Expected NGN ${payment.amount}, provider reports ${result.currency} ${result.amountPaid}. Wallet not credited.`,
        updatedAt: now,
      });
      return { ...payment, status: "REVIEW", amountPaid: result.amountPaid };
    }
    let credited = false;
    const settled = await db.runTransaction(async (tx) => {
      credited = false;
      const fresh = (await tx.get(ref)).data() as PaymentDoc;
      if (fresh.status !== "PENDING") return fresh;
      const driverRef = db.collection(COL.drivers).doc(payment.uid);
      const entryRef = driverRef.collection("wallet").doc(`topup-${reference}`);
      const entry: WalletEntryDoc = {
        id: entryRef.id,
        kind: "top_up",
        amount: payment.amount,
        method: payment.method,
        note: `Top-up by ${METHOD_WORDS[payment.method]}`,
        createdAt: now,
        reference,
      };
      tx.update(ref, { status: "PAID", paidAt: now, amountPaid: result.amountPaid, channel: result.channel, providerRef: result.providerRef, updatedAt: now });
      tx.set(driverRef, { balance: FieldValue.increment(payment.amount), updatedAt: now }, { merge: true });
      tx.set(entryRef, entry);
      credited = true;
      return { ...fresh, status: "PAID" as const, paidAt: now, amountPaid: result.amountPaid };
    });
    if (credited) await walletCreditPush(payment.uid, payment.amount, reference);
    return settled;
  }
  if (result.status === "FAILED" || result.status === "REVERSED") {
    await ref.update({ status: result.status, updatedAt: now });
    return { ...payment, status: result.status };
  }
  return payment;
}

/** The simulator's checkout page calls this to play the part of a customer who paid. */
export async function markSimulatedPaid(uid: string, reference: string) {
  const ref = adminDb().collection(COL.payments).doc(reference);
  const payment = (await ref.get()).data() as PaymentDoc | undefined;
  if (!payment || payment.uid !== uid) throw new HttpError(404, "We can't find that payment.");
  if (payment.provider !== "simulator") throw new HttpError(409, "Only simulated payments can be marked paid here.");
  if (paymentConfig().production) throw new HttpError(409, "The payment simulator is off in production.");
  await ref.update({ simPaidAt: Date.now(), updatedAt: Date.now() });
  return settlePayment(reference);
}

/** Re-checks unfinished payments from the last day, for payments whose webhook never arrived. */
export async function reconcilePending() {
  const since = Date.now() - 24 * 3_600_000;
  const pending = await adminDb().collection(COL.payments).where("status", "==", "PENDING").where("createdAt", ">=", since).orderBy("createdAt", "desc").limit(50).get();
  let settled = 0;
  for (const doc of pending.docs) {
    const result = await settlePayment(doc.id).catch((err) => {
      console.error(`Reconcile ${doc.id}:`, err instanceof Error ? err.message : err);
      return null;
    });
    if (result?.status === "PAID") settled++;
  }
  return { checked: pending.size, settled };
}

export async function handleWebhook(rawBody: string, signature: string | null) {
  const { secretKey } = paymentConfig();
  if (!secretKey || !providerNamed("paystack").signatureValid(rawBody, signature)) {
    console.warn("A Paystack webhook arrived with an invalid signature and was ignored.");
    return { accepted: false };
  }
  let event: { event?: string; data?: { reference?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { accepted: true };
  }
  const reference = event?.data?.reference;
  // A Paystack account has one webhook address, so another site's payments may land here too.
  const known = typeof reference === "string" && (await adminDb().collection(COL.payments).doc(reference).get()).exists;
  if (event?.event === "charge.success" && known) {
    // Settled before answering, because a serverless function can freeze once it has responded.
    // If this fails, the reconcile job still catches it.
    await settlePayment(reference as string).catch((err) => console.error(`Webhook ${reference}:`, err instanceof Error ? err.message : err));
  }
  return { accepted: true };
}

/* ---------- Day tickets ---------- */

export async function buyDayTicket(uid: string): Promise<DayTicket> {
  const db = adminDb();
  const settings = await getSettings();
  return db.runTransaction(async (tx) => {
    const driverRef = db.collection(COL.drivers).doc(uid);
    const driver = (await tx.get(driverRef)).data() as DriverDoc | undefined;
    if (!driver || driver.status !== "approved") throw new HttpError(403, "Only approved drivers can buy a day ticket.");
    const type = driver.vehicle.type;
    const price = type === "car" ? settings.ticketCar : settings.ticketBike;
    const now = Date.now();
    const date = lagosDate(now);
    const ticketRef = driverRef.collection("tickets").doc(`${date}-${type}`);
    if ((await tx.get(ticketRef)).exists) throw new HttpError(409, "You already have today's ticket.");
    const balance = driver.balance ?? 0;
    if (balance < price) throw new HttpError(402, `Your wallet has ${naira(balance)}. Top up to buy today's ${naira(price)} ticket.`);
    const ticket: DayTicket = { id: ticketRef.id, number: `MZ-${randomInt(4000, 9000)}`, serviceDate: date, vehicleType: type, price, boughtAt: now };
    const entryRef = driverRef.collection("wallet").doc(`ticket-${ticketRef.id}`);
    const entry: WalletEntryDoc = { id: entryRef.id, kind: "ticket", amount: -price, note: "Day ticket", createdAt: now };
    tx.set(ticketRef, ticket);
    tx.set(entryRef, entry);
    tx.update(driverRef, { balance: FieldValue.increment(-price), online: true, updatedAt: now });
    return ticket;
  });
}

/* ---------- Matching ---------- */

const LIVE_STAGES: Trip["stage"][] = ["to_pickup", "at_pickup", "on_trip", "payment"];

/** The customer picks a driver's bid. Creates the trip and closes the request, once, for one driver. */
export async function acceptBid(uid: string, bidId: string, tripId: string): Promise<TripDoc> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(tripId) || !/^[A-Za-z0-9_-]{1,60}$/.test(bidId)) throw new HttpError(400, "Bad request.");
  const db = adminDb();
  const fare = fareSettings(await getSettings());
  return db.runTransaction(async (tx) => {
    const bidRef = db.collection(COL.bids).doc(bidId);
    const bid = (await tx.get(bidRef)).data() as BidDoc | undefined;
    if (!bid) throw new HttpError(404, "That offer is no longer there.");
    const reqRef = db.collection(COL.requests).doc(bid.requestId);
    const req = (await tx.get(reqRef)).data() as RequestDoc | undefined;
    if (!req || req.customerUid !== uid) throw new HttpError(403, "That isn't your request.");
    if (req.status !== "open") throw new HttpError(409, "This request already has a driver, or it has ended.");
    if (bid.status !== "active") throw new HttpError(409, "That driver has withdrawn their offer.");
    const tripRef = db.collection(COL.trips).doc(tripId);
    if ((await tx.get(tripRef)).exists) throw new HttpError(409, "That trip already exists.");
    const allBids = await tx.get(db.collection(COL.bids).where("requestId", "==", req.id));
    if (!req.scheduledFor) {
      // A driver already on a trip can only be booked for one next job.
      const busy = await tx.get(db.collection(COL.trips).where("driverUid", "==", bid.driverUid).where("stage", "in", LIVE_STAGES));
      if (busy.size >= 1 && (!bid.nextJob || busy.size >= 2)) throw new HttpError(409, "That driver has just taken another job. Choose someone else.");
    }

    const now = Date.now();
    const trip: TripDoc = {
      id: tripId,
      requestId: req.id,
      mode: req.mode,
      customer: req.customer,
      customerUid: req.customerUid,
      driver: bid.driver,
      driverUid: bid.driverUid,
      members: [req.customerUid, bid.driverUid],
      pickupId: req.pickupId,
      dropId: req.dropId,
      pickupPlace: req.pickupPlace,
      dropPlace: req.dropPlace,
      price: bid.nextJob ? nextJobPrice(bid.amount, fare) : bid.amount,
      nextJob: bid.nextJob ? { ...bid.nextJob, fullPrice: bid.amount } : undefined,
      receiver: req.mode === "send" ? req.receiver : undefined,
      rideClass: req.rideClass,
      scheduledFor: req.scheduledFor,
      flight: req.flight,
      payMethod: req.payMethod,
      notes: [req.parcel, ...req.notes].filter(Boolean) as string[],
      stage: req.scheduledFor ? "scheduled" : "to_pickup",
      stageAt: now,
      createdAt: now,
      etaMin: bid.etaMin,
      customerPaid: false,
      driverConfirmedPaid: false,
    };
    tx.set(tripRef, trip);
    tx.update(reqRef, { status: "matched" });
    for (const b of allBids.docs) {
      const status = b.id === bidId ? "won" : b.get("status") === "active" ? "lost" : b.get("status");
      if (status !== b.get("status")) tx.update(b.ref, { status });
    }
    return trip;
  });
}
