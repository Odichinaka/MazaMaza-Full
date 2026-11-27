/**
 * Road route between two points, for prices, trip times and the line on the map:
 *   GET /api/route?from=<lng>,<lat>&to=<lng>,<lat>  →  { km, freeFlowMin, path: [[lng, lat], …] }
 *
 * Forwards to an OSRM server set by ROUTING_URL (the self-hosted one in deploy/osrm, e.g. http://osrm:5000).
 * In development without it, the public OSRM demo server is used (light use only, never production). With no
 * routing server the app keeps its straight-line estimate, so nothing breaks.
 */

const DEMO = "https://router.project-osrm.org";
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

function thin(points: [number, number][]): [number, number][] {
  const step = Math.max(1, Math.ceil(points.length / 200));
  const kept = points.filter((_, i) => i % step === 0);
  if (kept[kept.length - 1] !== points[points.length - 1]) kept.push(points[points.length - 1]);
  return kept.map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const from = point(url.searchParams.get("from"));
  const to = point(url.searchParams.get("to"));
  if (!from || !to) return Response.json({ error: "Give from and to as lng,lat." }, { status: 400 });

  const base = process.env.ROUTING_URL?.trim().replace(/\/$/, "") || (process.env.NODE_ENV === "production" ? "" : DEMO);
  if (!base) return Response.json({ error: "No routing server configured." }, { status: 503 });

  const key = `${from};${to}`;
  const hit = cache.get(key);
  const headers = { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" };
  if (hit && Date.now() - hit.at < DAY) return new Response(hit.body, { headers });

  try {
    const res = await fetch(`${base}/route/v1/driving/${from};${to}?overview=full&geometries=geojson`, {
      headers: { "User-Agent": "maza-maza-web" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const j = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = j.routes?.[0];
    if (!res.ok || !r) return Response.json({ error: "No route found." }, { status: 404 });
    const body = JSON.stringify({ km: Math.round(r.distance / 100) / 10, freeFlowMin: r.duration / 60, path: thin(r.geometry.coordinates) });
    if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), body });
    return new Response(body, { headers });
  } catch {
    return Response.json({ error: "The routing server didn't answer." }, { status: 502 });
  }
}
