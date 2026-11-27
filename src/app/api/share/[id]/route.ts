import { COL, decodeTrip, omit, type TripDoc } from "@/lib/firebase/model";
import { adminDb } from "@/lib/server/firebase-admin";

/**
 * A shared trip-tracking link (/share/<trip id>): family following a ride, or the receiver of a delivery.
 * Anyone with the link sees the trip, without the payout account or anyone's user id.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return Response.json({ trip: null }, { status: 404 });
  const doc = await adminDb().collection(COL.trips).doc(id).get();
  if (!doc.exists) return Response.json({ trip: null }, { status: 404 });
  const data = doc.data() as TripDoc;
  const trip = decodeTrip(data, "");
  const driver = omit(trip.driver, "payout");
  return Response.json(
    { trip: { ...trip, driver, customerSource: "bot", driverSource: "bot" }, places: [data.pickupPlace, data.dropPlace] },
    { headers: { "Cache-Control": "no-store" } },
  );
}
