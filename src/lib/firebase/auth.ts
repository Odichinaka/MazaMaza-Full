"use client";

// Phone sign-in. Our server texts a 6-digit code through BulkSMSNigeria and checks it (see lib/server/otp.ts),
// then hands back a Firebase custom token, so Firebase Auth still holds the account and guards the data.
// With no SMS key set (local development) the server says the code instead of texting it.

import {
  EmailAuthProvider,
  linkWithCredential,
  onIdTokenChanged,
  reauthenticateWithCredential,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
  unlink,
  updatePassword,
  verifyBeforeUpdateEmail,
  type User,
} from "firebase/auth";
import { firebaseAuth } from "./client";

export class AuthError extends Error {}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AuthError("No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new AuthError(data.error ?? "Something went wrong. Try again.");
  return data;
}

/** Texts a sign-in code. In local development without an SMS key, resolves with the code to show. */
export async function sendCode(phone: string): Promise<{ devCode?: string; resendIn: number }> {
  return post("/api/auth/send-code", { phone });
}

/** Checks the code and signs in to Firebase. Throws an AuthError with words to show. */
export async function confirmCode(phone: string, code: string): Promise<User> {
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

/* ---------- Optional password (email + password linked to the phone account) ---------- */

const code = (err: unknown) => (typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "");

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
      return "For your safety, log in again with a code to your phone, then try this again.";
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
