import { handle, HttpError, publicOrigin, requireUser } from "@/lib/server/firebase-admin";
import { startTopUp } from "@/lib/server/wallet";
import type { TopUpMethod } from "@/lib/types";

/** Starts a wallet top-up: a Paystack checkout link, or a one-off account to transfer into. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { amount?: unknown; method?: unknown } | null;
  if (typeof body?.amount !== "number" || typeof body?.method !== "string") throw new HttpError(400, "Bad request.");
  return Response.json(await startTopUp(uid, Math.round(body.amount), body.method as TopUpMethod, publicOrigin(req)));
});
