import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { linkPhoneTo, nigerianMobile } from "@/lib/server/otp";

/** Checks a code and adds that number to the signed-in account, so someone who joined with Google can use either. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { phone?: unknown; code?: unknown } | null;
  const phone = nigerianMobile(body?.phone);
  if (!phone) throw new HttpError(400, "Enter a Nigerian mobile number.");
  await linkPhoneTo(uid, phone, body?.code);
  return Response.json({ ok: true });
});
