// Runs the app for testing two people in one browser: each tab gets its own sign-in (customer in one tab, driver
// in another). Uses the Firebase project in .env.local and builds into .next-test, so it can run beside `next dev`.
// Usage: npm run dev:test [-- --port 3101]
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const port = process.argv.includes("--port") ? process.argv[process.argv.indexOf("--port") + 1] : "3101";
if (!/^\d+$/.test(port)) throw new Error(`Bad port: ${port}`);
const env = { ...process.env, NEXT_PUBLIC_PER_TAB_LOGIN: "1", NEXT_DIST_DIR: ".next-test" };
const child = spawn(`node node_modules/next/dist/bin/next dev --port ${port}`, { stdio: "inherit", env, shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
