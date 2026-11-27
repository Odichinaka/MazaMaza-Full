import { handle, HttpError } from "@/lib/server/firebase-admin";
import { nigerianMobile, verifyLoginCode } from "@/lib/server/otp";

/** Checks a sign-in code and returns a Firebase custom token for that phone's account. */
export const POST = handle(async (req) => {
  const body = (await req.json().catch(() => null)) as { phone?: unknown; code?: unknown } | null;
  const phone = nigerianMobile(body?.phone);
  if (!phone) throw new HttpError(400, "Enter a Nigerian mobile number.");
  const { token } = await verifyLoginCode(phone, body?.code);
  return Response.json({ token });
});
