"use client";

// Registers this phone or computer for push notifications (Web Push), so alerts arrive with the app closed.
// The browser gives a subscription; the server stores it against the signed-in account and sends to it.
// iPhone: works once Maza-Maza is added to the home screen (iOS 16.4+).

import { idToken } from "./auth";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !!PUBLIC_KEY;

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function post(path: string, body: unknown) {
  const token = await idToken();
  if (!token) return;
  await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }).catch(() => {});
}

/** Subscribes this device for the signed-in account. Only works once notifications are allowed. */
export async function enablePush() {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
    await post("/api/push/subscribe", { subscription: sub.toJSON() });
    return true;
  } catch (err) {
    console.warn("Couldn't turn on push notifications:", err);
    return false;
  }
}

/** Before signing out: stop this device getting the account's alerts, so the next person here doesn't. */
export async function disablePush() {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await post("/api/push/unsubscribe", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  } catch {
    /* best effort */
  }
}

/** Tells the server something happened that the other person should hear about, even with their app closed. */
export function pushEvent(type: "bid" | "trip" | "message" | "application" | "report", id: string, what?: string) {
  void post("/api/push/event", { type, id, what });
}
