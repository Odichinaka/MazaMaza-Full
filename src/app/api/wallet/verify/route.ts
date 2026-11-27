import { COL, type PaymentDoc } from "@/lib/firebase/model";
import { adminDb, handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { settlePayment } from "@/lib/server/wallet";

/** The driver is back from checkout (or says they've sent the transfer): ask Paystack and credit if paid. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { reference?: unknown } | null;
  if (typeof body?.reference !== "string" || body.reference.length > 80) throw new HttpError(400, "Bad request.");
  const owner = (await adminDb().collection(COL.payments).doc(body.reference).get()).data() as PaymentDoc | undefined;
  if (!owner || owner.uid !== uid) throw new HttpError(404, "We can't find that payment.");
  const payment = await settlePayment(body.reference);
  return Response.json({ reference: payment.reference, status: payment.status, amount: payment.amount });
});
