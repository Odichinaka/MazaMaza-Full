import rivers from "./data/rivers.json";

/**
 * Maza-Maza covers one state, starting from its capital. Everything area-specific (places, map, service area, copy) reads
 * from here. `npm run places` makes the outline and the list of local governments from OpenStreetMap.
 */
export const CITY = {
  name: "Port Harcourt",
  state: "Rivers State",
  /** Roughly the middle of the city's spread, between Diobu, GRA and Rumuokoro. Maps open here. */
  center: { lat: 4.83, lng: 7.0 },
  /** The built-up city, where jams slow everyone down: Choba, Igwuruta, Oyigbo Road and Borokiri are all within this. */
  trafficKm: 14,
  /** Where the app puts your pickup until you choose one or share your location. */
  defaultPickupId: "gra2",
} as const;

/** The 23 local governments, for drivers to say where they work. */
export const LOCALS: readonly string[] = rivers.locals;

const OUTLINE = rivers.outline as [lng: number, lat: number][][];
const all = OUTLINE.flat();
/** West, south, east, north. */
export const STATE_BOX: [number, number, number, number] = [
  Math.min(...all.map((p) => p[0])),
  Math.min(...all.map((p) => p[1])),
  Math.max(...all.map((p) => p[0])),
  Math.max(...all.map((p) => p[1])),
];
/** The state's border as map lines. */
export const STATE_LINES = OUTLINE.map((r) => [...r, r[0]]);
/** Phones are often a street or two out, so someone right by the border still counts. About 500 m. */
const SLACK = 0.0045;

/** Whether a spot is in the state we cover. */
export function inServiceArea({ lat, lng }: { lat: number; lng: number }) {
  if (lng < STATE_BOX[0] - SLACK || lng > STATE_BOX[2] + SLACK || lat < STATE_BOX[1] - SLACK || lat > STATE_BOX[3] + SLACK) return false;
  let inside = false;
  for (const ring of OUTLINE)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j];
      const [bx, by] = ring[i];
      if (by > lat !== ay > lat && lng < ((ax - bx) * (lat - by)) / (ay - by) + bx) inside = !inside;
      const len = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = len ? Math.max(0, Math.min(1, ((lng - ax) * (bx - ax) + (lat - ay) * (by - ay)) / len)) : 0;
      if (Math.hypot(lng - ax - (bx - ax) * t, lat - ay - (by - ay) * t) < SLACK) return true;
    }
  return inside;
}
