// The app's Firebase connection. Everything on screen comes from it: there are no stand-in people, trips or payments.
// The NEXT_PUBLIC_ values are inlined at build time, so these are constants on both server and client.

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || undefined,
};

/** False when this copy was built without its Firebase settings. It then says so and stops (components/app/providers.tsx). */
export const CONNECTED = !!firebaseConfig.projectId && !!firebaseConfig.apiKey;
/** Using the local Firebase emulators rather than a real project. */
export const EMULATORS = CONNECTED && process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";
export const EMULATOR_HOST = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST || "127.0.0.1";
/**
 * Each browser tab keeps its own sign-in and data, so one browser can be a customer in one tab and a driver in
 * another. On with the emulators, or with NEXT_PUBLIC_PER_TAB_LOGIN=1 (npm run dev:test). Never in production.
 */
export const PER_TAB = EMULATORS || process.env.NEXT_PUBLIC_PER_TAB_LOGIN === "1";

/**
 * Who texts login codes: "firebase" (Firebase Authentication's own SMS) or "bulksms" (our server, through
 * eBulkSMS or BulkSMSNigeria). A build setting: change it and redeploy. See lib/firebase/auth.ts.
 */
export const SMS_PROVIDER: "firebase" | "bulksms" = process.env.NEXT_PUBLIC_SMS_PROVIDER === "firebase" ? "firebase" : "bulksms";
/**
 * The name login texts arrive under when it isn't Maza-Maza, so the code screen can mention it. Empty: no mention.
 */
export const SMS_SENDER_NAME = process.env.NEXT_PUBLIC_SMS_SENDER_NAME?.trim() ?? "";
/** Where Firebase's invisible reCAPTCHA (its check that a person, not a bot, asked for the code) mounts. */
export const RECAPTCHA_ID = "recaptcha-box";

/**
 * Firebase holds the password; the store only keeps this marker saying one is set, so the
 * password form shows "change" rather than "set". It is never a hash and is never checked.
 */
export const PASSWORD_MARKER = { salt: "", hash: "firebase", setAt: 0 };
