// Uploads firestore.rules, firestore.indexes.json and database.rules.json to the live Firebase project with the
// service-account key (FIREBASE_SERVICE_ACCOUNT in the environment or .env.local; JSON or base64).
// Used instead of `firebase deploy`, which needs a Firebase CLI login with project-level access.
// Usage: npm run deploy:rules
import { readFileSync } from "node:fs";
import { cert } from "firebase-admin/app";

function envValue(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined;
  }
}

const raw = envValue("FIREBASE_SERVICE_ACCOUNT");
if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT isn't set (in the environment or .env.local).");
const key = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
const project = key.project_id;
const dbUrl = envValue("NEXT_PUBLIC_FIREBASE_DATABASE_URL") || `https://${project}-default-rtdb.firebaseio.com`;
const { access_token: token } = await cert(key).getAccessToken();

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

// 1. Firestore security rules: a new ruleset, then point the cloud.firestore release at it.
const rules = await call("POST", `https://firebaserules.googleapis.com/v1/projects/${project}/rulesets`, {
  source: { files: [{ name: "firestore.rules", content: readFileSync("firestore.rules", "utf8") }] },
});
if (!rules.ok) throw new Error(`Firestore rules rejected (${rules.status}): ${JSON.stringify(rules.data?.error ?? rules.data)}`);
const release = { name: `projects/${project}/releases/cloud.firestore`, rulesetName: rules.data.name };
// Update the existing release (Firestore creates one with the database); create it only if missing.
let rel = await call("PATCH", `https://firebaserules.googleapis.com/v1/${release.name}`, { release });
if (rel.status === 404) rel = await call("POST", `https://firebaserules.googleapis.com/v1/projects/${project}/releases`, release);
const problems = [];
if (rel.ok) console.log("Firestore rules: live");
else problems.push(`Firestore rules (${rel.status} ${rel.data?.error?.status}): needs the "Firebase Rules Admin" role, or paste firestore.rules in the console`);

// 2. Firestore composite indexes. Existing ones are left alone; new ones build in the background.
const { indexes } = JSON.parse(readFileSync("firestore.indexes.json", "utf8"));
for (const ix of indexes) {
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/collectionGroups/${ix.collectionGroup}/indexes`;
  const res = await call("POST", url, { queryScope: ix.queryScope, fields: ix.fields });
  const label = `${ix.collectionGroup}(${ix.fields.map((f) => f.fieldPath).join(", ")})`;
  if (res.ok) console.log(`Index ${label}: building`);
  else if (res.status === 409) console.log(`Index ${label}: already there`);
  else problems.push(`Index ${label} (${res.status} ${res.data?.error?.status})`);
}

// 3. Realtime Database rules.
const rtdb = await fetch(`${dbUrl}/.settings/rules.json`, {
  method: "PUT",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: readFileSync("database.rules.json", "utf8"),
});
if (rtdb.ok) console.log("Realtime Database rules: live");
else problems.push(`Realtime Database rules (${rtdb.status}): ${(await rtdb.text()).slice(0, 200)}`);

if (problems.length) {
  console.error(["", "Not uploaded:", ...problems.map((p) => `- ${p}`)].join("\n"));
  process.exit(1);
}
