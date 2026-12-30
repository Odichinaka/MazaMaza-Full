import { handle, requireUser } from "@/lib/server/firebase-admin";
import { checkPayout, listBanks } from "@/lib/server/payout";

/** The banks a driver can choose from. */
export const GET = handle(async (req) => {
  await requireUser(req);
  return Response.json({ banks: await listBanks() });
});

/** Asks the bank whose account a number is. With `save`, it becomes the account passengers see. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { bankCode?: unknown; accountNumber?: unknown; save?: unknown } | null;
  return Response.json({ payout: await checkPayout(uid, body?.bankCode, body?.accountNumber, body?.save === true) });
});
