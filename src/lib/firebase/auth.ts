"use client";

// Phone sign-in. NEXT_PUBLIC_SMS_PROVIDER picks who texts the 6-digit code:
//  • "firebase": Firebase Authentication texts and checks it itself (signInWithPhoneNumber, with an invisible
//    reCAPTCHA). No BulkSMSNigeria approval needed. The screen must render <div id={RECAPTCHA_ID} />.
//  • "bulksms" (default): our server texts it through BulkSMSNigeria and checks it (lib/server/otp.ts), then hands
//    back a Firebase custom token. With no SMS key (local development) the server says the code instead.
// Either way it's the same Firebase account for a number: Firebase's phone sign-in finds the user who already has
// that number, and the BulkSMS route looks the number up (getUserByPhoneNumber) before creating anyone.
//
// Google is the other way in, for when a text doesn't come. Firebase can't know that a Google account and a phone
// number are the same person, so an account holds both only after its owner connects them: connectGoogle() from a
// phone account, linkPhone() from a Google one.

import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onIdTokenChanged,
  reauthenticateWithCredential,
  RecaptchaVerifier,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  unlink,
  updatePassword,
  verifyBeforeUpdateEmail,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import { firebaseAuth } from "./client";
import { RECAPTCHA_ID, SMS_PROVIDER } from "./env";

export class AuthError extends Error {}

/** "+234 803 000 0000" → "+2348030000000", the form Firebase wants. */
const e164 = (phone: string) => `+${phone.replace(/\D/g, "")}`;

// Firebase route: the code sent last, kept in memory between the phone and code screens (a reload starts over).
let pending: { phone: string; result: ConfirmationResult } | null = null;
let verifier: RecaptchaVerifier | null = null;

function dropVerifier() {
  try {
    verifier?.clear();
  } catch {
    /* its element may already be gone after moving between screens */
  }
  verifier = null;
}

/** Firebase's phone sign-in errors in words people understand. */
function smsMessage(err: unknown) {
  const c = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  switch (c) {
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "That phone number doesn't look right.";
    case "auth/invalid-verification-code":
      return "That code isn't right. Check it and try again.";
    case "auth/code-expired":
    case "auth/missing-verification-id":
      return "That code has expired. Ask for a new one.";
    case "auth/too-many-requests":
    case "auth/quota-exceeded":
      return "Too many codes for now. Wait a few minutes and try again.";
    case "auth/captcha-check-failed":
    case "auth/invalid-app-credential":
      return "We couldn't check you're not a robot. Reload the page and try again.";
    case "auth/network-request-failed":
      return "No connection. Check your internet and try again.";
    case "auth/user-disabled":
      return "This account is closed. Contact support from the Help page.";
    case "auth/operation-not-allowed":
    case "auth/billing-not-enabled":
    case "auth/unauthorized-domain":
      console.error("Firebase phone sign-in isn't set up for this site:", c);
      return "We can't send codes right now. Please try again later.";
    default:
      console.warn("Phone sign-in failed:", c || err);
      return "We couldn't send or check your code. Try again.";
  }
}

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  let res: Response;
  try {
    const headers = { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) };
    res = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw new AuthError("No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new AuthError(data.error ?? "Something went wrong. Try again.");
  return data;
}

/** Texts a sign-in code. BulkSMS route in local development without an SMS key: resolves with the code to show. */
export async function sendCode(phone: string): Promise<{ devCode?: string; resendIn: number }> {
  if (SMS_PROVIDER === "firebase") {
    const auth = firebaseAuth();
    dropVerifier();
    if (!document.getElementById(RECAPTCHA_ID)) throw new AuthError("Reload the page and try again.");
    verifier = new RecaptchaVerifier(auth, RECAPTCHA_ID, { size: "invisible" });
    try {
      pending = { phone, result: await signInWithPhoneNumber(auth, e164(phone), verifier) };
    } catch (err) {
      dropVerifier();
      throw new AuthError(smsMessage(err));
    }
    return { resendIn: 30 };
  }
  return post("/api/auth/send-code", { phone });
}

/** Checks the code and signs in to Firebase. Throws an AuthError with words to show. */
export async function confirmCode(phone: string, code: string): Promise<User> {
  if (SMS_PROVIDER === "firebase") {
    if (!pending || pending.phone !== phone) throw new AuthError("That code has expired. Ask for a new one.");
    try {
      const { user } = await pending.result.confirm(code);
      pending = null;
      dropVerifier();
      return user;
    } catch (err) {
      throw new AuthError(smsMessage(err));
    }
  }
  const { token } = await post<{ token: string }>("/api/auth/verify-code", { phone, code });
  try {
    return (await signInWithCustomToken(firebaseAuth(), token)).user;
  } catch {
    throw new AuthError("We couldn't sign you in. Try again.");
  }
}

export const signOutFirebase = () => signOut(firebaseAuth());

export const onUserChanged = (cb: (user: User | null) => void) => onIdTokenChanged(firebaseAuth(), cb);

export const currentUser = () => firebaseAuth().currentUser;

/** The signed-in user's ID token for calling the app's API, or null when signed out. */
export async function idToken() {
  const user = firebaseAuth().currentUser;
  return user ? user.getIdToken() : null;
}

export async function isAdminUser(fresh = false) {
  const user = firebaseAuth().currentUser;
  if (!user) return false;
  return (await user.getIdTokenResult(fresh)).claims.admin === true;
}

export const authMessage = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong signing you in. Try again.");

const code = (err: unknown) => (typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "");

/* ---------- Google ---------- */

const GOOGLE = "google.com";

/** Always shows Google's account list, so a shared phone doesn't pick the wrong person. */
function googleProvider() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: "select_account" });
  return p;
}

/** The person closed Google's window, or tapped twice. Nothing went wrong. */
const changedMind = (err: unknown) => ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(code(err));

function googleMessage(err: unknown) {
  switch (code(err)) {
    case "auth/popup-blocked":
      return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/network-request-failed":
      return "No connection. Check your internet and try again.";
    case "auth/user-disabled":
      return "This account is closed. Contact support from the Help page.";
    case "auth/credential-already-in-use":
    case "auth/email-already-in-use":
      return "That Google account already has its own Maza-Maza account. Use a different one.";
    case "auth/requires-recent-login":
      return "For your safety, log out and log in again, then try this again.";
    case "auth/unauthorized-domain":
    case "auth/operation-not-allowed":
      console.error("Google sign-in isn't set up for this site:", code(err));
      return "Google isn't available right now. Use your phone number instead.";
    default:
      console.warn("Google sign-in failed:", code(err) || err);
      return "Google sign-in didn't work. Try again, or use your phone number.";
  }
}

/** Opens Google's window and signs in. Null when the person closes it. Call it straight from a tap, or it's blocked. */
export async function signInWithGoogle(): Promise<User | null> {
  try {
    return (await signInWithPopup(firebaseAuth(), googleProvider())).user;
  } catch (err) {
    if (changedMind(err)) return null;
    throw new AuthError(googleMessage(err));
  }
}

/** Adds Google to the signed-in account, so either way in opens the same one. False when the person closes the window. */
export async function connectGoogle() {
  const user = firebaseAuth().currentUser;
  if (!user) throw new AuthError("Log in again to connect Google.");
  try {
    await linkWithPopup(user, googleProvider());
    return true;
  } catch (err) {
    if (changedMind(err)) return false;
    throw new AuthError(googleMessage(err));
  }
}

export interface LoginMethods {
  /** The connected Google account, if there is one. */
  google: { name: string; email: string } | null;
  /** Whether a phone number has been checked with a code, so it can log in to this account. */
  phone: boolean;
}

/** How the signed-in person can log in. Null when signed out. */
export async function loginMethods(): Promise<LoginMethods | null> {
  const auth = firebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  const google = user.providerData.find((p) => p.providerId === GOOGLE);
  return { google: google ? { name: google.displayName ?? "", email: google.email ?? "" } : null, phone: !!user.phoneNumber };
}

/** Checks a code from sendCode() and adds that number to the signed-in Google account, so it can log in too. */
export async function linkPhone(phone: string, sms: string) {
  const user = firebaseAuth().currentUser;
  if (!user) throw new AuthError("Log in again to add your number.");
  await post("/api/auth/link-phone", { phone, code: sms }, await user.getIdToken());
  await user.reload();
  await user.getIdToken(true);
}

/** For someone who used Google but already has a phone account: removes the empty Google one, then signs out. */
export async function leaveEmptyAccount() {
  const user = firebaseAuth().currentUser;
  // If it can't be removed it's only an empty account left behind, so carry on to the phone log in.
  if (user) await post("/api/auth/leave-empty", {}, await user.getIdToken()).catch(() => {});
  await signOut(firebaseAuth());
}

/* ---------- Optional password (email + password linked to the account) ---------- */

/** Firebase's password errors in words people understand. */
function passwordMessage(err: unknown) {
  switch (code(err)) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "That email and password don't match. If you haven't set a password, log in with your phone.";
    case "auth/email-already-in-use":
    case "auth/credential-already-in-use":
      return "Another Maza-Maza account already uses this email. Use a different email in your profile.";
    case "auth/weak-password":
      return "Choose a longer password.";
    case "auth/too-many-requests":
      return "Too many tries. Wait a few minutes and try again.";
    case "auth/requires-recent-login":
      return "For your safety, log out and log in again, then try this again.";
    case "auth/network-request-failed":
      return "No connection. Check your internet and try again.";
    default:
      return "Something went wrong. Try again.";
  }
}

/** Whether the signed-in account has a password linked. */
export const hasPassword = (user: User | null = firebaseAuth().currentUser) => !!user?.providerData.some((p) => p.providerId === "password");

function signedInUser() {
  const user = firebaseAuth().currentUser;
  if (!user) throw new AuthError("Log in again to change your password.");
  return user;
}

/** Sets, or changes (with the current password), the password for logging in with this email. */
export async function savePassword(email: string, next: string, current?: string) {
  const user = signedInUser();
  try {
    if (hasPassword(user)) {
      const linked = user.providerData.find((p) => p.providerId === "password")?.email ?? email;
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(linked, current ?? ""));
      await updatePassword(user, next);
    } else {
      await linkWithCredential(user, EmailAuthProvider.credential(email.trim().toLowerCase(), next));
    }
  } catch (err) {
    throw new AuthError(code(err) === "auth/invalid-credential" || code(err) === "auth/wrong-password" ? "That's not your current password." : passwordMessage(err));
  }
}

/** Removes the password after checking the current one. Phone codes keep working. */
export async function removePassword(current: string) {
  const user = signedInUser();
  const linked = user.providerData.find((p) => p.providerId === "password")?.email;
  if (!linked) return;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(linked, current));
    await unlink(user, "password");
  } catch (err) {
    throw new AuthError(code(err) === "auth/invalid-credential" || code(err) === "auth/wrong-password" ? "That's not your current password." : passwordMessage(err));
  }
}

/**
 * Changing the profile email while a password is set: after checking the current password, Firebase emails a
 * link to the new address, and password log in switches to it once that's opened. False when nothing to do.
 */
export async function changeLoginEmail(email: string, current: string) {
  const user = signedInUser();
  const next = email.trim().toLowerCase();
  const linked = user.providerData.find((p) => p.providerId === "password")?.email;
  if (!linked || linked === next) return false;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(linked, current));
    await verifyBeforeUpdateEmail(user, next);
    return true;
  } catch (err) {
    throw new AuthError(code(err) === "auth/invalid-credential" || code(err) === "auth/wrong-password" ? "That's not your current password." : passwordMessage(err));
  }
}

/** Logs in with email and password. */
export async function signInWithPassword(email: string, password: string): Promise<User> {
  try {
    return (await signInWithEmailAndPassword(firebaseAuth(), email.trim().toLowerCase(), password)).user;
  } catch (err) {
    throw new AuthError(passwordMessage(err));
  }
}
