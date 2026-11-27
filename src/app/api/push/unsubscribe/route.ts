import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { removeSubscription } from "@/lib/server/push";

/** Stops pushes to this device for the signed-in account (on sign-out). */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") throw new HttpError(400, "Bad request.");
  await removeSubscription(uid, body.endpoint);
  return Response.json({ ok: true });
});
