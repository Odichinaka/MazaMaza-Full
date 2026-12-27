// Text messages through eBulkSMS (JSON API). It needs no approved sender ID: with dndsender on, texts go out under
// eBulkSMS's own fixed sender and also reach numbers on Do Not Disturb.
//
//   POST https://api.ebulksms.com/sendsms.json
//   → { response: { status: "SUCCESS", totalsent, cost } }    (cost is in units; a short text to MTN took 4 on 24 Dec 2026)
//   → HTTP 400 { response: { status: "AUTH_FAILURE" } }
//
// No imports from the app, so scripts/test-sms.mjs runs this same code.

const URL = "https://api.ebulksms.com/sendsms.json";

export interface EbulkAccount {
  /** The email used to log in at ebulksms.com. */
  username: string;
  apiKey: string;
  sender: string;
}

/** The account in these settings, or null when eBulkSMS isn't set up. */
export function ebulkAccount(env: Record<string, string | undefined>): EbulkAccount | null {
  const username = env.EBULKSMS_USERNAME?.trim();
  const apiKey = env.EBULKSMS_API_KEY?.trim();
  if (!username || !apiKey) return null;
  return { username, apiKey, sender: (env.EBULKSMS_SENDER?.trim() || "Maza Maza").slice(0, 11) };
}

/** What to log for each status. */
export const EBULK_PROBLEMS: Record<string, string> = {
  AUTH_FAILURE: "the eBulkSMS username (your login email) or API key is wrong",
  ACCOUNT_NOT_VERIFIED: "eBulkSMS hasn't verified this account yet, so it can't send (not in their docs; seen 24 Dec 2026)",
  INVALID_SENDER: "eBulkSMS refused the sender name",
  INSUFFICIENT_CREDIT: "not enough eBulkSMS units left (a short text to MTN takes about 4)",
  INVALID_RECIPIENT: "the phone number isn't valid",
  MISSING_RECIPIENT: "no valid phone number was given",
  INVALID_MESSAGE: "the message is too long or has characters that can't be texted",
};

/** Plain letters, digits and punctuation only: one odd character would make eBulkSMS refuse the whole text. */
export function plainText(s: string) {
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u20A6/g, "N")
    .normalize("NFKD")
    .replace(/[^\n\x20-\x7E]/g, "")
    .slice(0, 612);
}

export interface EbulkResult {
  status: string;
  sent: number;
  units: number;
}

/** Sends one text to one or more numbers (13 digits starting 234). Throws only if eBulkSMS can't be reached. */
export async function sendEbulk(account: EbulkAccount, to: string[], body: string): Promise<EbulkResult> {
  const res = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      SMS: {
        auth: { username: account.username, apikey: account.apiKey },
        message: { sender: account.sender, messagetext: plainText(body), flash: "0" },
        // "msidn" is how their API spells it.
        recipients: { gsm: to.map((msidn) => ({ msidn, msgid: crypto.randomUUID() })) },
        dndsender: "1",
      },
    }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as { response?: { status?: string; totalsent?: string | number; cost?: string | number } } | null;
  const r = data?.response;
  return { status: r?.status ?? `HTTP ${res.status}`, sent: Number(r?.totalsent ?? 0), units: Number(r?.cost ?? 0) };
}
