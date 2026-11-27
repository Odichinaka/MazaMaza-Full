import { handle, requireUser } from "@/lib/server/firebase-admin";
import { buyDayTicket } from "@/lib/server/wallet";

/** Buys today's ticket from the wallet balance. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  return Response.json({ ticket: await buyDayTicket(uid) });
});
