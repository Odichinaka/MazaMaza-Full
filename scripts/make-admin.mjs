// Gives a signed-up user the admin role (a Firebase custom claim), so they can open /admin.
// Usage: npm run make-admin -- +2348030000000          (against the emulators)
//        npm run make-admin -- +2348030000000 --live   (against the real project in .env.local)
// They need to sign out and back in (or wait up to an hour) for the role to reach their browser.
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const args = process.argv.slice(2);
const phone = args.find((a) => a.startsWith("+"));
const live = args.includes("--live");
if (!phone) {
  console.error("Give the phone number in international format, e.g. npm run make-admin -- +2348030000000");
  process.exit(1);
}

if (live) {
  let file = "";
  try {
    file = readFileSync(".env.local", "utf8");
  } catch {
    /* on the server the variables come from the environment instead */
  }
  const env = Object.fromEntries(
    file
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith("#") && l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
  );
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT is missing from .env.local.");
  // The JSON itself, or the JSON base64-encoded (as set in Coolify).
  const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  initializeApp({ credential: cert(JSON.parse(json)) });
} else {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  initializeApp({ projectId: "demo-maza-maza" });
}

const user = await getAuth().getUserByPhoneNumber(phone);
await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin: true });
console.log(`${phone} (${user.uid}) is now an admin. Sign out and back in to pick it up.`);
