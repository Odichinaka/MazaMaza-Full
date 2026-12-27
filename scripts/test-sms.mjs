// Sends one real text through eBulkSMS, with the same code and settings the live site uses (.env.coolify).
// Usage: node scripts/test-sms.mjs 08012345678
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { EBULK_PROBLEMS, ebulkAccount, sendEbulk } from "../src/lib/server/ebulksms.ts";

const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const digits = (process.argv[2] ?? "").replace(/\D/g, "").replace(/^234/, "").replace(/^0/, "");
if (!/^[789]\d{9}$/.test(digits)) stop("Add the phone number to text, e.g. node scripts/test-sms.mjs 08012345678");

const account = ebulkAccount(parseEnv(readFileSync(new URL("../.env.coolify", import.meta.url), "utf8")));
if (!account) stop("Fill in EBULKSMS_USERNAME and EBULKSMS_API_KEY in .env.coolify first. The key is at https://www.ebulksms.com/users/api");

const time = new Date().toLocaleTimeString("en-GB");
const result = await sendEbulk(account, [`234${digits}`], `Maza-Maza test text, sent at ${time}.`).catch((err) => ({ status: `couldn't connect: ${err.message}` }));
if (result.status === "SUCCESS") {
  console.log(`eBulkSMS accepted it at ${time} and used ${result.units} unit(s).`);
  console.log("Now check the phone: did it arrive, how long did it take, and what sender name does it show?");
} else {
  // Not process.exit(): right after a request it crashes Node on Windows.
  console.error(`Not sent (${result.status}): ${EBULK_PROBLEMS[result.status] ?? "eBulkSMS gave no reason"}.`);
  process.exitCode = 1;
}
