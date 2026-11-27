// Runs the app against the Firebase emulators (Auth, Firestore, Realtime Database) with a demo project,
// so nothing touches a real Firebase project or Paystack. The emulators keep their data in .firebase-data/
// between runs. Usage: npm run dev:cloud [-- --port 3100]
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Run from the project folder (where firebase.json is), wherever this was started from.
process.chdir(fileURLToPath(new URL("..", import.meta.url)));

const PROJECT = "demo-maza-maza";
const port = process.argv.includes("--port") ? process.argv[process.argv.indexOf("--port") + 1] : "3100";

const env = {
  ...process.env,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
  NEXT_PUBLIC_FIREBASE_DATABASE_URL: `http://127.0.0.1:9000?ns=${PROJECT}`,
  NEXT_PUBLIC_FIREBASE_EMULATORS: "1",
  GCLOUD_PROJECT: PROJECT,
  NEXT_DIST_DIR: ".next-cloud",
};

mkdirSync(".firebase-data", { recursive: true });
if (!/^\d+$/.test(port)) throw new Error(`Bad port: ${port}`);
// One command line, so the inner "next dev …" stays a single quoted argument on every shell.
const command = [
  "npx firebase emulators:exec",
  `--project ${PROJECT}`,
  "--only auth,firestore,database",
  "--ui",
  "--import=.firebase-data",
  "--export-on-exit=.firebase-data",
  `"next dev --port ${port}"`,
].join(" ");
const child = spawn(command, { stdio: "inherit", env, shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
