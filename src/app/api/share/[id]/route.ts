import { COL, decodeTrip, DRIVER_LOCATIONS, omit, type TripDoc } from "@/lib/firebase/model";
import { adminDb, adminRtdb } from "@/lib/server/firebase-admin";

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
  // Where the driver is, only while they're on this trip.
  const onTheRoad = ["to_pickup", "at_pickup", "on_trip"].includes(trip.stage);
  const at = onTheRoad ? await adminRtdb().ref(`${DRIVER_LOCATIONS}/${data.driverUid}`).get().then((x) => x.val()).catch(() => null) : null;
  const spot = at ? { lat: at.lat, lng: at.lng, at: at.at } : null;
  return Response.json(
    { trip: { ...trip, driver, customerSource: "other", driverSource: "other" }, spot, places: [data.pickupPlace, data.dropPlace] },
    { headers: { "Cache-Control": "no-store" } },
  );
}
