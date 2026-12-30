/**
 * Places anywhere in Rivers State, for the search box and for naming a spot on the map:
 *   GET /api/places?q=<text>&near=<lat>,<lng>  →  { places: [{ id, name, kind, area, lat, lng, rough? }, …] }
 *   GET /api/places?at=<lat>,<lng>             →  { near?, km?, local? }
 */

import { findPlaces, whereIs } from "@/lib/server/places";
import { CITY } from "@/lib/city";

const spot = (v: string | null) => {
  const m = v?.match(/^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
};

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const headers = { "Cache-Control": "public, max-age=86400" };
  try {
    if (params.has("at")) {
      const at = spot(params.get("at"));
      if (!at) return Response.json({ error: "Give at as lat,lng." }, { status: 400 });
      return Response.json(await whereIs(at.lat, at.lng), { headers });
    }
    const q = (params.get("q") ?? "").slice(0, 80);
    return Response.json({ places: await findPlaces(q, spot(params.get("near")) ?? CITY.center) }, { headers });
  } catch (e) {
    console.error("[places]", e);
    return Response.json({ error: "Couldn't search for places." }, { status: 500 });
  }
}
