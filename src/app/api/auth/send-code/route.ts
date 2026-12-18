import { handle, HttpError } from "@/lib/server/firebase-admin";
import { nigerianMobile, sendLoginCode } from "@/lib/server/otp";

/** Texts a 6-digit sign-in code to a Nigerian mobile number (BulkSMS route; see lib/firebase/auth.ts). */
export const POST = handle(async (req) => {
  // Firebase texts the codes on this site, so this route stays shut rather than spend BulkSMS credit for callers.
  if (process.env.NEXT_PUBLIC_SMS_PROVIDER === "firebase") throw new HttpError(409, "Codes are sent another way here. Reload the page and try again.");
  const body = (await req.json().catch(() => null)) as { phone?: unknown } | null;
  const phone = nigerianMobile(body?.phone);
  if (!phone) throw new HttpError(400, "Enter a Nigerian mobile number, like 803 000 0000.");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  return Response.json(await sendLoginCode(phone, ip));
});
