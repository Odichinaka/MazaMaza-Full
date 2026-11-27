import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { saveSubscription } from "@/lib/server/push";

/** Saves this device's push subscription against the signed-in account. */
export const POST = handle(async (req) => {
  const { uid, admin } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } } | null;
  try {
    await saveSubscription(uid, admin, body?.subscription ?? {});
  } catch {
    throw new HttpError(400, "Bad subscription.");
  }
  return Response.json({ ok: true });
});
