// Login codes. A 6-digit code is texted to the phone (lib/server/sms.ts); only a keyed hash of it is stored.
// When the right code comes back, the phone's Firebase account is found or created and a custom token issued.
//
// Limits: a new code every 30 seconds and 5 an hour per number, 20 an hour per network, 5 tries per code,
// codes last 10 minutes. The `otp` and `otpIp` collections are server-only (no rule allows them).

import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { adminAuth, adminDb, HttpError } from "./firebase-admin";
import { sendSms, smsConfig } from "./sms";

const CODE_TTL_MS = 10 * 60_000;
const RESEND_AFTER_MS = 30_000;
const SENDS_PER_HOUR = 5;
const SENDS_PER_IP_HOUR = 20;
const MAX_TRIES = 5;
const HOUR = 3_600_000;

interface OtpDoc {
  hash: string;
  expiresAt: number;
  tries: number;
  sentAt: number;
  sends: number[];
}

/** "+234 803 000 0000", "08030000000" or "2348030000000" → "2348030000000", or null if it isn't a Nigerian mobile. */
export function nigerianMobile(input: unknown) {
  if (typeof input !== "string") return null;
  const d = input.replace(/\D/g, "").replace(/^234/, "").replace(/^0/, "");
  return d.length === 10 && /^[789]/.test(d) ? `234${d}` : null;
}

function secret() {
  const s = process.env.OTP_SECRET?.trim();
  if (s) return s;
  if (smsConfig().production) throw new HttpError(503, "OTP_SECRET must be set in production.");
  return "maza-maza-development-only";
}

const hashCode = (phone: string, code: string) => createHmac("sha256", secret()).update(`${phone}:${code}`).digest("hex");
const ipKey = (ip: string) => createHash("sha256").update(`${secret()}:${ip}`).digest("hex").slice(0, 32);

export async function sendLoginCode(phone: string, ip: string) {
  const db = adminDb();
  const now = Date.now();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const ref = db.collection("otp").doc(phone);
  const ipRef = db.collection("otpIp").doc(ipKey(ip || "unknown"));

  await db.runTransaction(async (tx) => {
    const [cur, ipDoc] = [(await tx.get(ref)).data() as OtpDoc | undefined, (await tx.get(ipRef)).data() as { sends: number[] } | undefined];
    const sends = (cur?.sends ?? []).filter((t) => now - t < HOUR);
    const ipSends = (ipDoc?.sends ?? []).filter((t) => now - t < HOUR);
    if (cur && now - cur.sentAt < RESEND_AFTER_MS) throw new HttpError(429, `Wait ${Math.ceil((RESEND_AFTER_MS - (now - cur.sentAt)) / 1000)} seconds before asking for another code.`);
    if (sends.length >= SENDS_PER_HOUR) throw new HttpError(429, "Too many codes for this number. Try again in an hour.");
    if (ipSends.length >= SENDS_PER_IP_HOUR) throw new HttpError(429, "Too many codes from this network. Try again later.");
    tx.set(ref, { hash: hashCode(phone, code), expiresAt: now + CODE_TTL_MS, tries: 0, sentAt: now, sends: [...sends, now] } satisfies OtpDoc);
    tx.set(ipRef, { sends: [...ipSends, now] });
  });

  const result = await sendSms(phone, `Your Maza-Maza code is ${code}. It expires in 10 minutes. Never share it with anyone, not even Maza-Maza staff.`);
  // Never hand the code back in production, even if the sandbox is switched on by mistake.
  return { devCode: result.simulated && !smsConfig().production ? code : undefined, resendIn: RESEND_AFTER_MS / 1000 };
}

/** Checks a code and uses it up. Throws, with words to show, when it isn't right. */
async function checkCode(phone: string, code: unknown) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit code.");
  const db = adminDb();
  const ref = db.collection("otp").doc(phone);
  const now = Date.now();

  const outcome = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as OtpDoc | undefined;
    if (!cur || cur.expiresAt < now) return "expired" as const;
    if (cur.tries >= MAX_TRIES) return "locked" as const;
    const a = Buffer.from(cur.hash, "hex");
    const b = Buffer.from(hashCode(phone, code), "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      tx.update(ref, { tries: cur.tries + 1 });
      return cur.tries + 1 >= MAX_TRIES ? ("locked" as const) : ("wrong" as const);
    }
    // Used once: the code is spent, but the send history stays for the hourly limit.
    tx.update(ref, { hash: "", expiresAt: 0 });
    return "ok" as const;
  });

  if (outcome === "expired") throw new HttpError(400, "That code has expired. Ask for a new one.");
  if (outcome === "locked") throw new HttpError(429, "Too many wrong codes. Ask for a new one.");
  if (outcome === "wrong") throw new HttpError(400, "That code isn't right. Check it and try again.");
}

/** The account that logs in with this number, or null. */
const phoneHolder = (e164: string) =>
  adminAuth()
    .getUserByPhoneNumber(e164)
    .catch((err: { code?: string }) => {
      if (err?.code === "auth/user-not-found") return null;
      throw err;
    });

/** An account "exists" once it has a name (see pathAfterSignIn). Before that it's an unfinished sign-up. */
const isNamed = async (uid: string) => !!(await adminDb().collection("users").doc(uid).get()).data()?.name;

/** Right code: returns a Firebase custom token for that phone's account (creating it if new). */
export async function verifyLoginCode(phone: string, code: unknown) {
  await checkCode(phone, code);
  const e164 = `+${phone}`;
  const auth = adminAuth();
  const user = (await phoneHolder(e164)) ?? (await auth.createUser({ phoneNumber: e164 }));
  if (user.disabled) throw new HttpError(403, "This account is closed. Contact support from the Help page.");
  return { token: await auth.createCustomToken(user.uid), uid: user.uid };
}

/** Right code: the number can now log in to this (Google) account too, so one person keeps one account. */
export async function linkPhoneTo(uid: string, phone: string, code: unknown) {
  const auth = adminAuth();
  const e164 = `+${phone}`;
  const me = await auth.getUser(uid);
  if (me.phoneNumber === e164) return;
  if (me.phoneNumber) throw new HttpError(409, "You already log in with another number. Contact support to change it.");
  await checkCode(phone, code);
  const holder = await phoneHolder(e164);
  if (holder) {
    if (await isNamed(holder.uid)) throw new HttpError(409, "This number already has its own Maza-Maza account. Log in with your phone to use it.");
    // An unfinished sign-up with this number, by the person who just proved it's theirs: free the number.
    await auth.updateUser(holder.uid, { phoneNumber: null });
  }
  await auth.updateUser(uid, { phoneNumber: e164 });
}

/** Removes an account whose owner never finished signing up. Leaves any account with a name or a phone number alone. */
export async function removeIfEmpty(uid: string) {
  const auth = adminAuth();
  if ((await auth.getUser(uid)).phoneNumber || (await isNamed(uid))) return false;
  await adminDb().collection("users").doc(uid).delete();
  await auth.deleteUser(uid);
  return true;
}
