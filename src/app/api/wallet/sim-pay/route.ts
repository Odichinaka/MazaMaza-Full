import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { markSimulatedPaid } from "@/lib/server/wallet";

/** The payment simulator's "Pay" button. Off in production. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { reference?: unknown } | null;
  if (typeof body?.reference !== "string") throw new HttpError(400, "Bad request.");
  const payment = await markSimulatedPaid(uid, body.reference);
  return Response.json({ reference: payment.reference, status: payment.status, amount: payment.amount });
});
