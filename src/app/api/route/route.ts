/**
 * Road route between two points, for prices, trip times and the line on the map:
 *   GET /api/route?from=<lng>,<lat>&to=<lng>,<lat>  →  { km, freeFlowMin, path: [[lng, lat], …] }
 *
 * Worked out here from the area's road data (lib/server/roads), so it needs no other service. If ROUTING_URL names an
 * OSRM server (the self-hosted one in deploy/osrm, e.g. http://osrm:5000), that's asked first. A place too far from any
 * road we know gets a 404, and the app keeps its straight-line estimate.
 */

import { findRoute } from "@/lib/server/roads";

const cache = new Map<string, { at: number; body: string }>();
const DAY = 86_400_000;

const point = (v: string | null) => {
  const m = v?.match(/^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?)$/);
  if (!m) return null;
  const lng = Number(m[1]);
  const lat = Number(m[2]);
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
  // About 1 m: enough for routing, and nearby requests share a cache entry.
  return `${lng.toFixed(5)},${lat.toFixed(5)}`;
};

interface Found {
  metres: number;
  seconds: number;
  path: [number, number][];
}

async function askServer(base: string, from: string, to: string): Promise<Found | null> {
  const res = await fetch(`${base}/route/v1/driving/${from};${to}?overview=full&geometries=geojson`, {
    headers: { "User-Agent": "maza-maza-web" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const j = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
  const r = j.routes?.[0];
  return res.ok && r ? { metres: r.distance, seconds: r.duration, path: r.geometry.coordinates } : null;
}

function thin(points: [number, number][]): [number, number][] {
  const step = Math.max(1, Math.ceil(points.length / 400));
  const kept = points.filter((_, i) => i % step === 0);
  if (kept[kept.length - 1] !== points[points.length - 1]) kept.push(points[points.length - 1]);
  return kept.map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const from = point(url.searchParams.get("from"));
  const to = point(url.searchParams.get("to"));
  if (!from || !to) return Response.json({ error: "Give from and to as lng,lat." }, { status: 400 });

  const key = `${from};${to}`;
  const hit = cache.get(key);
  const headers = { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" };
  if (hit && Date.now() - hit.at < DAY) return new Response(hit.body, { headers });

  try {
    const base = process.env.ROUTING_URL?.trim().replace(/\/$/, "");
    const ends = [from, to].map((p) => p.split(",").map(Number) as [number, number]);
    const r = (base && (await askServer(base, from, to).catch(() => null))) || (await findRoute(ends[0], ends[1]));
    if (!r) return Response.json({ error: "No route found." }, { status: 404 });
    const body = JSON.stringify({ km: Math.round(r.metres / 100) / 10, freeFlowMin: r.seconds / 60, path: thin(r.path) });
    if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), body });
    return new Response(body, { headers });
  } catch (e) {
    console.error("[route]", e);
    return Response.json({ error: "Couldn't work out the route." }, { status: 500 });
  }
}
