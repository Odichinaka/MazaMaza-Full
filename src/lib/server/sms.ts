// Texts sent by our server: SOS alerts, and login codes when NEXT_PUBLIC_SMS_PROVIDER=bulksms.
// They go through eBulkSMS (./ebulksms.ts) when EBULKSMS_USERNAME and EBULKSMS_API_KEY are set, otherwise through
// BulkSMSNigeria (API v2). Without either, or with their sandbox on, no text
// is sent: on a developer's computer the code shows on screen instead, and the public site refuses.
//
//   POST https://www.bulksmsnigeria.com/api/v2/sms   Authorization: Bearer <token>
//   { from, to: "2348030000000", body, gateway, append_sender }
//   → { status: "success", code: "BSNG-0000", data: { message_id, cost, ... } }
//   → { status: "error", code: "BSNG-xxxx", error: { message, code, description } }
//
// Login codes must go on the corporate/OTP route ("otp"); the default "direct-refund" route rejects them
// (BSNG-2013). BULKSMSNIGERIA_SANDBOX=1 uses their sandbox: same token, no real text, no charge.

import { EBULK_PROBLEMS, ebulkAccount, sendEbulk, type EbulkAccount } from "./ebulksms";
import { HttpError } from "./firebase-admin";

const LIVE_URL = "https://www.bulksmsnigeria.com/api/v2";
const SANDBOX_URL = "https://www.bulksmsnigeria.com/api/sandbox/v2";

const emulated = () => !!process.env.FIRESTORE_EMULATOR_HOST || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";

export function smsConfig() {
  const token = process.env.BULKSMSNIGERIA_API_TOKEN?.trim() ?? "";
  const production = process.env.NODE_ENV === "production" && !emulated();
  const ebulk = ebulkAccount(process.env);
  if (production && !token && !ebulk) throw new HttpError(503, "Text messages aren't set up yet (no eBulkSMS or BulkSMSNigeria key).");
  const sandbox = process.env.BULKSMSNIGERIA_SANDBOX === "1";
  // The sandbox answers "sent" without texting anybody.
  if (production && sandbox && !ebulk) throw new HttpError(503, "Text messages aren't set up yet (BULKSMSNIGERIA_SANDBOX is on).");
  return {
    ebulk,
    token,
    production,
    sandbox,
    baseUrl: sandbox ? SANDBOX_URL : LIVE_URL,
    // Up to 11 letters or digits, and it must be approved for the OTP route in the BulkSMSNigeria dashboard.
    sender: (process.env.BULKSMSNIGERIA_SENDER?.trim() || "MazaMaza").slice(0, 11),
    gateway: process.env.BULKSMSNIGERIA_GATEWAY?.trim() || "otp",
  };
}

export interface SmsResult {
  sent: boolean;
  /** Only when no text went out: what it would have said, so development can show it. */
  unsent?: string;
  messageId?: string | null;
}

/** What to tell the person, and what to log, for BulkSMSNigeria's error codes. */
const PROBLEMS: Record<string, string> = {
  "BSNG-1001": "the API token is wrong or missing",
  "BSNG-1002": "the BulkSMSNigeria account is disabled",
  "BSNG-1003": "the BulkSMSNigeria account is dormant",
  "BSNG-1005": "the account needs BulkSMSNigeria's approval before sending",
  "BSNG-1009": "this server's IP address isn't on the account's whitelist",
  "BSNG-2004": "the sender ID format is invalid",
  "BSNG-2011": "the sender ID isn't registered or approved yet",
  "BSNG-2013": "codes must use the OTP route (set BULKSMSNIGERIA_GATEWAY=otp and get the sender ID approved for it)",
  "BSNG-3001": "the SMS wallet balance is too low (sending pauses below ₦500)",
  "BSNG-3003": "the daily sending limit is used up",
  "BSNG-3004": "too many requests to BulkSMSNigeria",
  "BSNG-3006": "BulkSMSNigeria's gateway is down",
};

async function sendThroughEbulk(account: EbulkAccount, to: string, body: string): Promise<SmsResult> {
  const numbers = to.split(",");
  const result = await sendEbulk(account, numbers, body).catch((err) => {
    console.error("eBulkSMS unreachable:", err instanceof Error ? err.message : err);
    throw new HttpError(502, "We couldn't text your code just now. Try again in a minute.");
  });
  if (result.status !== "SUCCESS") {
    console.error(`eBulkSMS send failed (${result.status}): ${EBULK_PROBLEMS[result.status] ?? "no reason given"}`);
    if (result.status === "INVALID_RECIPIENT") throw new HttpError(400, "We can't text that number. Check it and try again.");
    throw new HttpError(502, "We couldn't text your code just now. Try again in a minute.");
  }
  if (result.sent < numbers.length) console.warn(`eBulkSMS accepted ${result.sent} of ${numbers.length} numbers.`);
  return { sent: true };
}

/** Sends one text. `to` is 13 digits starting 234, or several of them separated by commas. */
export async function sendSms(to: string, body: string): Promise<SmsResult> {
  const { ebulk, token, baseUrl, sender, gateway, sandbox } = smsConfig();
  if (ebulk) return sendThroughEbulk(ebulk, to, body);
  if (!token) {
    console.log(`[sms not sent] to ${to}: ${body}`);
    return { sent: false, unsent: body };
  }
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/sms`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      // The sandbox rejects every gateway name (checked 24 Nov 2026), so it gets none.
      body: JSON.stringify({ from: sender, to, body, append_sender: "none", ...(sandbox ? {} : { gateway }) }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (err) {
    console.error("BulkSMSNigeria unreachable:", err instanceof Error ? err.message : err);
    throw new HttpError(502, "We couldn't text your code just now. Try again in a minute.");
  }
  const data = (await res.json().catch(() => null)) as {
    status?: string;
    code?: string;
    message?: string;
    data?: { message_id?: string; id?: string; gateway_used?: string; route_notice?: string; skipped_recipients?: string[]; errors?: Record<string, string[]> };
    error?: { message?: string; code?: string };
  } | null;

  if (!res.ok || data?.status !== "success") {
    const code = data?.code ?? data?.error?.code ?? `HTTP ${res.status}`;
    const detail = data?.data?.errors ? JSON.stringify(data.data.errors) : (data?.error?.message ?? data?.message ?? "unknown error");
    console.error(`BulkSMSNigeria send failed (${code}): ${PROBLEMS[code] ?? detail}`);
    if (code === "BSNG-2006" || code === "BSNG-3002") throw new HttpError(400, "We can't text that number. Check it and try again.");
    if (code === "BSNG-3004") throw new HttpError(429, "Too many codes right now. Try again in a minute.");
    throw new HttpError(502, "We couldn't text your code just now. Try again in a minute.");
  }
  if (data.data?.skipped_recipients?.includes(to)) {
    console.error(`BulkSMSNigeria skipped ${to} on the ${gateway} route: ${data.data.route_notice ?? "no notice"}`);
    throw new HttpError(502, "We couldn't text a code to that network yet. Try again later or contact support.");
  }
  if (data.data?.route_notice) console.warn(`BulkSMSNigeria route notice: ${data.data.route_notice}`);
  if (sandbox) console.log(`[sms sandbox] to ${to}: ${body}`);
  return { sent: !sandbox, messageId: data.data?.message_id ?? data.data?.id ?? null, unsent: sandbox ? body : undefined };
}

/**
 * The BulkSMSNigeria balance in naira, for an admin health check. The live API answers
 * { data: { status: "success" }, balance: { total_balance, sms_wallet, … } }, unlike its docs.
 */
export async function smsBalance() {
  const { token, baseUrl } = smsConfig();
  if (!token) return null;
  const res = await fetch(`${baseUrl}/balance`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
  const data = (await res.json().catch(() => null)) as {
    status?: string;
    data?: { status?: string; balance?: number };
    balance?: { total_balance?: number; sms_wallet?: string };
  } | null;
  if (data?.status !== "success" && data?.data?.status !== "success") return null;
  return { total: Number(data.balance?.total_balance ?? data.data?.balance ?? 0), smsWallet: Number(data.balance?.sms_wallet ?? 0) };
}
