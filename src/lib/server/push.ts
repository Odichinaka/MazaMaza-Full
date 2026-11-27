// Sends Web Push notifications to everyone's registered devices. Subscriptions live in the server-only
// `pushSubs` collection (no security rule allows browsers to read it). Dead subscriptions are removed.

import { createHash } from "node:crypto";
import { sendNotification, setVapidDetails } from "web-push";
import { adminDb } from "./firebase-admin";

export interface PushMessage {
  title: string;
  body: string;
  href?: string;
  /** Same tag replaces the earlier alert instead of stacking. */
  tag?: string;
  /** Stays on screen until tapped, with a longer buzz (SOS). */
  urgent?: boolean;
}

interface SubDoc {
  uid: string;
  admin: boolean;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: number;
}

let ready: boolean | null = null;
function configured() {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) {
    console.warn("Push notifications are off: NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY aren't set.");
    return (ready = false);
  }
  const subject = process.env.VAPID_SUBJECT?.trim() || (process.env.APP_URL?.startsWith("https://") ? process.env.APP_URL : "mailto:push@maza-maza.invalid");
  setVapidDetails(subject!, pub, priv);
  return (ready = true);
}

const subId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 40);

export async function saveSubscription(uid: string, admin: boolean, sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }) {
  if (typeof sub?.endpoint !== "string" || !sub.endpoint.startsWith("https://") || typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") {
    throw new Error("Bad subscription");
  }
  const doc: SubDoc = { uid, admin, endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, createdAt: Date.now() };
  await adminDb().collection("pushSubs").doc(subId(sub.endpoint)).set(doc);
}

export async function removeSubscription(uid: string, endpoint: string) {
  const ref = adminDb().collection("pushSubs").doc(subId(endpoint));
  const snap = await ref.get();
  if (snap.exists && snap.get("uid") === uid) await ref.delete();
}

async function sendTo(docs: FirebaseFirestore.QueryDocumentSnapshot[], msg: PushMessage) {
  if (!configured() || !docs.length) return 0;
  const payload = JSON.stringify(msg);
  let sent = 0;
  await Promise.all(
    docs.map(async (d) => {
      const s = d.data() as SubDoc;
      try {
        await sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: msg.urgent ? 3600 : 6 * 3600, urgency: msg.urgent ? "high" : "normal" });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        // Gone or no longer valid: the person uninstalled, cleared data or turned notifications off.
        if (code === 404 || code === 410) await d.ref.delete().catch(() => {});
        else console.warn(`Push to ${s.uid} failed:`, code ?? (err as Error).message);
      }
    }),
  );
  return sent;
}

/** Sends to every device the person has signed in on. */
export async function pushToUser(uid: string, msg: PushMessage) {
  const snap = await adminDb().collection("pushSubs").where("uid", "==", uid).limit(10).get();
  return sendTo(snap.docs, msg);
}

/** Sends to every admin's devices (SOS alerts). */
export async function pushToAdmins(msg: PushMessage) {
  const snap = await adminDb().collection("pushSubs").where("admin", "==", true).limit(50).get();
  return sendTo(snap.docs, msg);
}
