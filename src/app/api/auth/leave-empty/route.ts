import { handle, requireUser } from "@/lib/server/firebase-admin";
import { removeIfEmpty } from "@/lib/server/otp";

/** Someone used Google, then said they already have a phone account: removes the empty one Google just made. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  return Response.json({ removed: await removeIfEmpty(uid) });
});
