import { handle, HttpError } from "@/lib/server/firebase-admin";
import { nigerianMobile, sendLoginCode } from "@/lib/server/otp";

/** Texts a 6-digit sign-in code to a Nigerian mobile number. */
export const POST = handle(async (req) => {
  const body = (await req.json().catch(() => null)) as { phone?: unknown } | null;
  const phone = nigerianMobile(body?.phone);
  if (!phone) throw new HttpError(400, "Enter a Nigerian mobile number, like 803 000 0000.");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  return Response.json(await sendLoginCode(phone, ip));
});
