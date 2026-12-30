// What each event tells the other person, sent as a push so it arrives with their app closed. The browser only
// says "this bid/trip/message changed"; the server reads the record itself, checks the caller is part of it and
// writes the words, so nobody can push arbitrary text to someone else. Each alert goes out once (pushLog).

import { firstName, naira, clock } from "../format";
import { COL, type BidDoc, type MessageDoc, type ReportDoc, type TripDoc, type UserDoc, type ApplicationDoc } from "../firebase/model";
import { adminDb, HttpError } from "./firebase-admin";
import { pushToAdmins, pushToUser, type PushMessage } from "./push";
import { countRating } from "./ratings";
import { sendSms } from "./sms";

const MIN = 60_000;

/** True the first time a key is seen, false after. Atomic, so two containers can't both send. */
async function once(key: string) {
  const id = key.replace(/[^A-Za-z0-9:_-]/g, "_").slice(0, 300);
  try {
    await adminDb().collection("pushLog").doc(id).create({ at: Date.now() });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 6) return false; // ALREADY_EXISTS
    throw err;
  }
}

async function send(key: string, uid: string, msg: PushMessage) {
  if (await once(key)) await pushToUser(uid, msg);
}

async function load<T>(col: string, id: string) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new HttpError(400, "Bad request.");
  const snap = await adminDb().collection(col).doc(id).get();
  if (!snap.exists) throw new HttpError(404, "Not found.");
  return snap.data() as T;
}

const flightNote = (t: TripDoc) =>
  t.flight?.kind === "departure" ? ` for your ${clock(t.flight.time)} flight${t.flight.number ? ` ${t.flight.number}` : ""}` : t.flight ? " at the airport" : "";

/** A driver accepted or countered a customer's offer. */
async function bidEvent(uid: string, id: string) {
  const b = await load<BidDoc>(COL.bids, id);
  if (b.driverUid !== uid) throw new HttpError(403, "Not yours.");
  if (b.status !== "active") return;
  await send(`bid:${id}:${b.kind}:${b.amount}`, b.customerUid, {
    title: `${b.driver.short} ${b.kind === "accept" ? "accepted" : "countered"} ${naira(b.amount)}`,
    body: b.kind === "accept" ? "Tap to choose them before someone else does." : "Accept their price or wait for other drivers.",
    href: `/ride/request/${b.requestId}`,
    tag: `request-${b.requestId}`,
  });
}

/** A trip moved on: tell whoever didn't make the change. */
async function tripEvent(uid: string, id: string) {
  const t = await load<TripDoc>(COL.trips, id);
  if (!t.members.includes(uid)) throw new HttpError(403, "Not your trip.");
  const driver = firstName(t.driver.name);
  const customer = firstName(t.customer.name);
  const toCustomer = (key: string, title: string, body = "", href = `/ride/trip/${id}`) => send(`trip:${id}:${key}`, t.customerUid, { title, body, href, tag: `trip-${id}` });
  const toDriver = (key: string, title: string, body = "", href = `/driver/trip/${id}`) => send(`trip:${id}:${key}`, t.driverUid, { title, body, href, tag: `trip-${id}` });

  if (uid === t.driverUid) {
    if (t.stage === "to_pickup") await toCustomer("to_pickup", `${driver} is on the way`, `About ${t.etaMin} min. ${t.driver.vehicle.description}, ${t.driver.vehicle.plate}.`);
    if (t.stage === "at_pickup") await toCustomer("at_pickup", `${driver} has arrived`, `Look for ${t.driver.vehicle.plate}, ${t.driver.vehicle.description}.`);
    if (t.stage === "payment") await toCustomer("payment", "You've arrived", `Pay ${driver} ${naira(t.price)}.`);
    if (t.stage === "cancelled" && t.cancelledBy === "driver") await toCustomer("cancelled", `${driver} cancelled the trip`, "Send your offer again to find another driver.", "/ride");
  }
  if (uid === t.customerUid) {
    if (t.rating) await countRating(t);
    if (t.stage === "cancelled" && t.cancelledBy === "customer") await toDriver("cancelled", `${customer} cancelled the trip`, "", "/driver");
    if (t.customerPaid) await toDriver("paid", `${customer} says they've paid ${naira(t.price)}`, "Confirm once the money is with you.");
    if (t.rating) await toDriver("rated", `${customer} rated the trip ${t.rating} star${t.rating === 1 ? "" : "s"}`);
  }
}

/** A chat message: tell the other person on the trip. */
async function messageEvent(uid: string, id: string) {
  const m = await load<MessageDoc>(COL.messages, id);
  if (m.senderUid !== uid) throw new HttpError(403, "Not yours.");
  const t = await load<TripDoc>(COL.trips, m.tripId);
  const toDriver = uid === t.customerUid;
  const other = toDriver ? t.driverUid : t.customerUid;
  const from = toDriver ? firstName(t.customer.name) : firstName(t.driver.name);
  await send(`msg:${id}`, other, {
    title: from,
    body: m.body.length > 120 ? `${m.body.slice(0, 117)}…` : m.body,
    href: toDriver ? `/driver/trip/${t.id}/chat` : `/ride/trip/${t.id}/chat`,
    tag: `chat-${t.id}`,
  });
}

/** An admin approved or turned down a driver application. */
async function applicationEvent(admin: boolean, id: string) {
  if (!admin) throw new HttpError(403, "Admins only.");
  const a = await load<ApplicationDoc>(COL.applications, id);
  if (a.status === "approved") await send(`app:${id}:approved`, a.uid, { title: "You're approved to drive", body: "Top up your wallet and buy your first day ticket.", href: "/driver" });
  if (a.status === "rejected") await send(`app:${id}:rejected:${a.note ?? ""}`, a.uid, { title: "Your application needs changes", body: a.note ?? "Open the app to see what to fix.", href: "/driver" });
}

/**
 * SOS: text the safety team at once and alert every admin's devices. How many were really reached goes on the report,
 * and the app tells the person exactly that (components/app/sos-sheet.tsx).
 */
async function reportEvent(uid: string, id: string) {
  const r = await load<ReportDoc>(COL.reports, id);
  if (r.fromUid !== uid) throw new HttpError(403, "Not yours.");
  if (r.kind !== "sos" || !(await once(`sos:${id}`))) return;
  const person = (await adminDb().collection(COL.users).doc(uid).get()).data() as UserDoc | undefined;
  const caller = person?.phone ? ` Call them: ${person.phone}.` : "";
  const text = `Maza-Maza SOS.${caller} ${r.message}`.slice(0, 600);
  const phones = (process.env.SAFETY_PHONES ?? "").split(",").map((p) => p.replace(/\D/g, "")).filter((p) => /^234\d{10}$/.test(p));
  if (!phones.length) console.error(`SOS ${id} received but SAFETY_PHONES isn't set, so no one was texted.`);
  const [texts, pushes] = await Promise.allSettled([
    phones.length ? sendSms(phones.join(","), text) : Promise.resolve({ sent: false }),
    pushToAdmins({ title: "SOS: someone needs help", body: r.message.slice(0, 160), href: "/admin/reports", tag: `sos-${id}`, urgent: true }),
  ]);
  for (const res of [texts, pushes]) if (res.status === "rejected") console.error(`SOS ${id} alert failed:`, res.reason);
  const alerted = (texts.status === "fulfilled" && texts.value.sent ? phones.length : 0) + (pushes.status === "fulfilled" ? pushes.value : 0);
  if (!alerted) console.error(`SOS ${id} reached nobody.`);
  await adminDb().collection(COL.reports).doc(id).update({ alerted });
}

export async function handleEvent(caller: { uid: string; admin: boolean }, type: unknown, id: unknown) {
  if (typeof id !== "string") throw new HttpError(400, "Bad request.");
  switch (type) {
    case "bid":
      return bidEvent(caller.uid, id);
    case "trip":
      return tripEvent(caller.uid, id);
    case "message":
      return messageEvent(caller.uid, id);
    case "application":
      return applicationEvent(caller.admin, id);
    case "report":
      return reportEvent(caller.uid, id);
    default:
      throw new HttpError(400, "Bad request.");
  }
}

/* ---------- Pushes the server sends itself ---------- */

export async function tripCreatedPush(t: TripDoc) {
  const customer = firstName(t.customer.name);
  const title = t.scheduledFor
    ? `Scheduled job: ${customer}, ${clock(t.scheduledFor)}`
    : t.nextJob
      ? `${customer} booked you as your next job`
      : `${customer} chose you at ${naira(t.price)}`;
  const body = t.scheduledFor ? `Pickup at ${t.pickupPlace.name}.` : t.nextJob ? `${naira(t.price)}. Pick up after this drop-off.` : `Head to ${t.pickupPlace.name}.`;
  await send(`trip:${t.id}:created`, t.driverUid, { title, body, href: `/driver/trip/${t.id}`, tag: `trip-${t.id}` }).catch((err) => console.warn("Push failed:", err));
}

export async function walletCreditPush(uid: string, amount: number, reference: string) {
  await send(`topup:${reference}`, uid, { title: `${naira(amount)} added to your wallet`, body: "You can buy today's ticket now.", href: "/driver/wallet" }).catch((err) => console.warn("Push failed:", err));
}

/**
 * Reminders for scheduled trips: the day before and an hour before for the customer, and "time to leave" for the
 * driver. Run every minute from a scheduler (POST /api/push/reminders).
 */
export async function sendReminders(now = Date.now()) {
  const snap = await adminDb().collection(COL.trips).where("stage", "==", "scheduled").where("scheduledFor", "<=", now + 25 * 60 * MIN).limit(200).get();
  let checked = 0;
  for (const doc of snap.docs) {
    const t = doc.data() as TripDoc;
    if (!t.scheduledFor || t.scheduledFor < now - 2 * 60 * MIN) continue;
    checked++;
    const lead = t.scheduledFor - now;
    const leaveAt = t.scheduledFor - (t.etaMin + 5) * MIN;
    const pickup = t.pickupPlace?.name ?? "the pickup";
    const href = `/ride/trip/${t.id}`;
    const driverHref = `/driver/trip/${t.id}`;
    if (lead <= 24 * 60 * MIN && t.scheduledFor - t.createdAt > 24 * 60 * MIN)
      await send(`rem:${t.id}:day`, t.customerUid, { title: "Your ride is tomorrow", body: `${firstName(t.driver.name)} picks you up at ${clock(t.scheduledFor)}${flightNote(t)}.`, href });
    if (lead <= 60 * MIN) {
      await send(`rem:${t.id}:hour`, t.customerUid, { title: `Pickup at ${clock(t.scheduledFor)}`, body: `In about ${Math.max(1, Math.round(lead / MIN))} min${flightNote(t)}. Get ready.`, href });
      await send(`rem:${t.id}:hour-driver`, t.driverUid, { title: `Scheduled pickup at ${clock(t.scheduledFor)}`, body: `${firstName(t.customer.name)} at ${pickup}.`, href: driverHref });
    }
    if (now >= leaveAt) await send(`rem:${t.id}:leave`, t.driverUid, { title: "Time to leave", body: `${firstName(t.customer.name)}'s ${clock(t.scheduledFor)} pickup at ${pickup}. Tap Start driving.`, href: driverHref, urgent: true });
  }
  return { checked };
}
