// A driver's stars: the plain average of what their passengers gave, worked out here so nobody can set their own.
// Each trip counts once, and changing your mind changes that trip's stars rather than adding more.

import { COL, type TripDoc } from "../firebase/model";
import { adminDb } from "./firebase-admin";

const FINISHED = ["payment", "completed"];

export async function countRating(trip: TripDoc) {
  const stars = trip.rating;
  if (!Number.isInteger(stars) || stars! < 1 || stars! > 5 || !FINISHED.includes(trip.stage)) return;
  const db = adminDb();
  const driver = db.collection(COL.drivers).doc(trip.driverUid);
  const mine = driver.collection("ratings").doc(trip.id);
  await db.runTransaction(async (tx) => {
    const [d, old] = [await tx.get(driver), await tx.get(mine)];
    if (!d.exists) return;
    const before = old.exists ? (old.get("stars") as number) : null;
    if (before === stars) return;
    const ratings = ((d.get("ratings") as number | undefined) ?? 0) + (before === null ? 1 : 0);
    const ratingSum = ((d.get("ratingSum") as number | undefined) ?? 0) + stars! - (before ?? 0);
    tx.set(mine, { stars, at: Date.now() });
    tx.update(driver, { ratings, ratingSum, rating: Math.round((ratingSum / ratings) * 10) / 10 });
  });
}
