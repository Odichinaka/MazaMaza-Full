import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";
import { tripCreatedPush } from "@/lib/server/push-events";
import { acceptBid } from "@/lib/server/wallet";

/** A customer accepts a driver's bid: creates the trip and closes the request in one transaction. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { bidId?: unknown; tripId?: unknown } | null;
  if (typeof body?.bidId !== "string" || typeof body?.tripId !== "string") throw new HttpError(400, "Bad request.");
  const trip = await acceptBid(uid, body.bidId, body.tripId);
  await tripCreatedPush(trip);
  return Response.json({ tripId: trip.id });
});
