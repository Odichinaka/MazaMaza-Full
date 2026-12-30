// The server's Firebase connection (Admin SDK). It skips the security rules, so only API routes use it,
// and only after checking who's calling. Never import this from a client component.

import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let db: Firestore | null = null;

/**
 * The service-account key from FIREBASE_SERVICE_ACCOUNT: the JSON itself, or the JSON base64-encoded
 * (easier to paste into Coolify's environment settings). Never a file in the repo.
 */
function serviceAccount(): Record<string, string> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  try {
    return JSON.parse(json) as Record<string, string>;
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT isn't valid JSON or base64-encoded JSON.");
  }
}

/** The public address of this app, for links that leave it (Paystack's return link). Works behind Traefik. */
export function publicOrigin(req: Request) {
  const configured = process.env.APP_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

function adminApp(): App {
  if (getApps().length) return getApp();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || undefined;
  // `firebase emulators:exec` sets these, and the SDK then needs no credentials.
  const emulated = !!process.env.FIRESTORE_EMULATOR_HOST || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";
  if (emulated) {
    process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
    process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
    process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= "127.0.0.1:9000";
    return initializeApp({ projectId, databaseURL });
  }
  const account = serviceAccount();
  if (account) return initializeApp({ credential: cert(account), projectId, databaseURL });
  // On Google Cloud (Cloud Run, App Hosting) the default credentials work without a key.
  return initializeApp({ projectId, databaseURL });
}

export function adminDb() {
  if (db) return db;
  db = getFirestore(adminApp());
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}

export const adminAuth = () => getAuth(adminApp());
/** The Realtime Database: drivers' live positions. */
export const adminRtdb = () => getDatabase(adminApp());

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The caller's user id, from the "Authorization: Bearer <Firebase ID token>" header. */
export async function requireUser(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Sign in first.");
  try {
    const decoded = await adminAuth().verifyIdToken(token);
    return { uid: decoded.uid, admin: decoded.admin === true, phone: decoded.phone_number ?? null, email: decoded.email ?? null };
  } catch {
    throw new HttpError(401, "Your session has expired. Sign in again.");
  }
}

/** Wraps a route handler so thrown HttpErrors become JSON responses and anything else a 500. */
export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
      console.error(err);
      return Response.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
    }
  };
}
