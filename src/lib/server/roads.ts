// Works out road routes inside the app: no routing server, no key, no fee, and trips never leave our own server.
// The roads of Rivers State come from data/roads/rivers.bin (OpenStreetMap, packed by scripts/build-roads.mjs). Speeds and turn
// delays follow OSRM's car profile, so times match what a self-hosted OSRM server (deploy/osrm) would give.

import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliDecompress } from "node:zlib";
import { dataFile } from "./data-file";

type Point = [lng: number, lat: number];
export interface RoadRoute {
  metres: number;
  seconds: number;
  path: Point[];
  /** Metres from each pin to the road it was joined to. A long way means the last part isn't by any road we know. */
  offRoad: [from: number, to: number];
}

/**
 * Stretches of road between junctions. Stretch `e` can be driven two ways: `e * 2` from its start to its end and
 * `e * 2 + 1` back again. The search moves between these "legs" rather than junctions, so turns can cost time or be banned.
 */
interface Roads {
  /** Driving seconds for each stretch, and what the search charges for it (more on private roads, so they're only used at the ends). */
  seconds: Float32Array;
  cost: Float32Array;
  metres: Float32Array;
  /** Bit 1: can be driven forwards. Bit 2: backwards. */
  ways: Uint8Array;
  /** Points of stretch e: lng, lat pairs (×1e5) from shape[start[e]] to shape[start[e + 1]]. */
  start: Uint32Array;
  shape: Int32Array;
  /** The junction each leg arrives at, and the legs leaving junction v: next[first[v]] to next[first[v + 1]]. */
  head: Uint32Array;
  first: Uint32Array;
  next: Uint32Array;
  /** How many roads meet at each junction, and the compass direction each leg sets off and arrives in. */
  meets: Uint8Array;
  leaves: Float32Array;
  arrives: Float32Array;
  /** Which network each stretch belongs to: the main one, or an island's own. No road joins two different ones. */
  net: Uint32Array;
  banned: Set<number>;
  fastest: number;
  grid: Map<number, number[]>;
}

const METRES = 1.11195; // per 1e-5 degree of latitude
const CELL = 500; // grid square, in 1e-5 degrees (about 550 m)
const SNAP_LIMIT = 3000; // metres: further than this from any road, there's no route
const PRIVATE = 5;
const cosAt = (lat5: number) => Math.cos((lat5 / 1e5) * (Math.PI / 180));
const cellOf = (cx: number, cy: number) => cy * 100_000 + cx;
const legPair = (from: number, to: number) => from * 2 ** 22 + to;

async function load(): Promise<Roads> {
  const buf: Buffer = await promisify(brotliDecompress)(await readFile(dataFile("roads", "rivers.bin")));
  if (buf.toString("latin1", 0, 4) !== "MZR1") throw new Error("Not a road file.");
  let at = 4;
  const uint = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      const b = buf[at++];
      n += (b & 127) * scale;
      if (b < 128) return n;
      scale *= 128;
    }
  };
  const int = () => {
    const n = uint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };

  const junctions = uint();
  const count = uint();
  const bans = uint();
  const place = new Int32Array(junctions * 2);
  for (let v = 0, x = 0, y = 0; v < junctions; v++) {
    place[v * 2] = x += int();
    place[v * 2 + 1] = y += int();
  }

  const r: Roads = {
    seconds: new Float32Array(count),
    cost: new Float32Array(count),
    metres: new Float32Array(count),
    ways: new Uint8Array(count),
    start: new Uint32Array(count + 1),
    shape: new Int32Array(0),
    head: new Uint32Array(count * 2),
    first: new Uint32Array(junctions + 1),
    next: new Uint32Array(0),
    meets: new Uint8Array(junctions),
    leaves: new Float32Array(count * 2),
    arrives: new Float32Array(count * 2),
    net: new Uint32Array(count),
    banned: new Set(),
    fastest: 1,
    grid: new Map(),
  };
  const shape: number[] = [];
  // Junctions joined by a road share a network. Each points towards its network's first junction.
  const joined = Uint32Array.from({ length: junctions }, (_, v) => v);
  const root = (v: number) => {
    while (joined[v] !== v) v = joined[v] = joined[joined[v]];
    return v;
  };
  for (let e = 0, a = 0; e < count; e++) {
    a += uint();
    const b = a + int();
    r.metres[e] = uint() / 10;
    const speed = uint() / 3.6;
    const flags = uint();
    r.seconds[e] = r.metres[e] / speed;
    r.cost[e] = r.seconds[e] * (flags & 4 ? PRIVATE : 1);
    r.fastest = Math.max(r.fastest, speed);
    r.ways[e] = flags & 3;
    r.start[e] = shape.length;
    let x = place[a * 2];
    let y = place[a * 2 + 1];
    shape.push(x, y);
    for (let i = flags >> 3; i > 0; i--) shape.push((x += int()), (y += int()));
    shape.push(place[b * 2], place[b * 2 + 1]);
    r.head[e * 2] = b;
    r.head[e * 2 + 1] = a;
    r.meets[a]++;
    r.meets[b]++;
    joined[root(a)] = root(b);
    if (flags & 1) r.first[a + 1]++;
    if (flags & 2) r.first[b + 1]++;
  }
  r.start[count] = shape.length;
  r.shape = Int32Array.from(shape);
  for (let e = 0; e < count; e++) r.net[e] = root(r.head[e * 2]);
  for (let i = 0; i < bans; i++) r.banned.add(legPair(uint(), uint()));

  for (let v = 0; v < junctions; v++) r.first[v + 1] += r.first[v];
  r.next = new Uint32Array(r.first[junctions]);
  const fill = r.first.slice();
  const heading = (i: number, j: number) => {
    const x = (r.shape[j] - r.shape[i]) * cosAt(r.shape[i + 1]);
    return (Math.atan2(x, r.shape[j + 1] - r.shape[i + 1]) * 180) / Math.PI;
  };
  for (let e = 0; e < count; e++) {
    if (r.ways[e] & 1) r.next[fill[r.head[e * 2 + 1]]++] = e * 2;
    if (r.ways[e] & 2) r.next[fill[r.head[e * 2]]++] = e * 2 + 1;
    const s = r.start[e];
    const t = r.start[e + 1] - 2;
    r.leaves[e * 2] = heading(s, s + 2);
    r.arrives[e * 2] = heading(t - 2, t);
    r.leaves[e * 2 + 1] = heading(t, t - 2);
    r.arrives[e * 2 + 1] = heading(s + 2, s);
    // Every grid square a stretch passes through, so the road nearest to a pin is quick to find.
    for (let i = s; i < t; i += 2) {
      const [x0, x1] = [r.shape[i], r.shape[i + 2]].map((n) => Math.floor(n / CELL)).sort((p, q) => p - q);
      const [y0, y1] = [r.shape[i + 1], r.shape[i + 3]].map((n) => Math.floor(n / CELL)).sort((p, q) => p - q);
      for (let cy = y0; cy <= y1; cy++)
        for (let cx = x0; cx <= x1; cx++) {
          const key = cellOf(cx, cy);
          const list = r.grid.get(key);
          if (!list) r.grid.set(key, [e]);
          else if (list[list.length - 1] !== e) list.push(e);
        }
    }
  }
  return r;
}

let roads: Promise<Roads> | null = null;
const loaded = () =>
  (roads ??= load().catch((e) => {
    roads = null; // try again next time
    throw e;
  }));

/** Where a pin meets the road: the stretch, how far along it (0 to 1), and which shape point comes just before. */
interface Snap {
  e: number;
  part: number;
  after: number;
  x: number;
  y: number;
  away: number;
}

/** The nearest road to a pin in each network within reach. With `quick`, stops at the nearest road of all. */
function snaps(r: Roads, lng: number, lat: number, quick: boolean): Snap[] {
  const px = lng * 1e5;
  const py = lat * 1e5;
  const cos = cosAt(py);
  const cx = Math.floor(px / CELL);
  const cy = Math.floor(py / CELL);
  const best = new Map<number, Snap>();
  let nearest = SNAP_LIMIT;
  // Look in wider and wider rings, until nothing further out could be nearer than what's been found.
  const rings = Math.ceil(SNAP_LIMIT / (CELL * METRES)) + 1;
  for (let ring = 0; ring <= rings; ring++) {
    if (quick && best.size && nearest < (ring - 1) * CELL * METRES * cos) break;
    for (let y = cy - ring; y <= cy + ring; y++)
      for (let x = cx - ring; x <= cx + ring; x += Math.abs(y - cy) === ring || !ring ? 1 : ring * 2)
        for (const e of r.grid.get(cellOf(x, y)) ?? []) {
          let limit = best.get(r.net[e])?.away ?? SNAP_LIMIT;
          let hit: Snap | null = null;
          let walked = 0;
          let found = 0;
          for (let i = r.start[e]; i < r.start[e + 1] - 2; i += 2) {
            const ax = r.shape[i];
            const ay = r.shape[i + 1];
            const dx = (r.shape[i + 2] - ax) * cos;
            const dy = r.shape[i + 3] - ay;
            const len = Math.hypot(dx, dy);
            const t = len ? Math.max(0, Math.min(1, ((px - ax) * cos * dx + (py - ay) * dy) / (len * len))) : 0;
            const away = Math.hypot((px - ax) * cos - dx * t, py - ay - dy * t) * METRES;
            if (away < limit) {
              limit = away;
              hit = { e, part: 0, after: i, x: ax + (dx / cos) * t, y: ay + dy * t, away };
              found = walked + len * t;
            }
            walked += len;
          }
          if (!hit) continue;
          hit.part = walked ? found / walked : 0;
          best.set(r.net[e], hit);
          nearest = Math.min(nearest, hit.away);
        }
  }
  return [...best.values()].sort((a, b) => a.away - b.away);
}

/** Joins both pins to the same network, as near to each as possible. Null when no road we know of joins them. */
function snapBoth(r: Roads, from: Point, to: Point): [Snap, Snap] | null {
  const [a] = snaps(r, ...from, true);
  const [b] = snaps(r, ...to, true);
  if (!a || !b) return null;
  if (r.net[a.e] === r.net[b.e]) return [a, b];
  const starts = snaps(r, ...from, false);
  const ends = snaps(r, ...to, false);
  let best: [Snap, Snap] | null = null;
  for (const s of starts) {
    const t = ends.find((x) => r.net[x.e] === r.net[s.e]);
    if (t && (!best || s.away + t.away < best[0].away + best[1].away)) best = [s, t];
  }
  return best;
}

/** Seconds lost turning from one leg into another, as OSRM reckons it: sharp turns slow you down, U-turns cost the most. */
function turnDelay(r: Roads, from: number, to: number) {
  const uTurn = from >> 1 === to >> 1;
  if (r.meets[r.head[from]] <= 2 && !uTurn) return 0;
  const angle = Math.abs(((r.leaves[to] - r.arrives[from] + 540) % 360) - 180);
  return 7.5 / (1 + Math.exp(6.5 - (13 * angle) / 180)) + (uTurn ? 20 : 0);
}

/** A binary heap of legs, nearest first. */
class Queue {
  private keys: number[] = [];
  private legs: number[] = [];
  get size() {
    return this.keys.length;
  }
  get lowest() {
    return this.keys[0];
  }
  push(key: number, leg: number) {
    const { keys, legs } = this;
    let i = keys.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      keys[i] = keys[up];
      legs[i] = legs[up];
      i = up;
    }
    keys[i] = key;
    legs[i] = leg;
  }
  pop() {
    const { keys, legs } = this;
    const out = legs[0];
    const key = keys.pop() as number;
    const leg = legs.pop() as number;
    const n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c];
        legs[i] = legs[c];
        i = c;
      }
      keys[i] = key;
      legs[i] = leg;
    }
    return out;
  }
}

/** The quickest drive between two points, or null if either is too far from any road we know, or no road joins them. */
export async function findRoute(from: Point, to: Point): Promise<RoadRoute | null> {
  const r = await loaded();
  const ends = snapBoth(r, from, to);
  if (!ends) return null;
  const [a, b] = ends;

  const can = (leg: number) => (r.ways[leg >> 1] & (leg % 2 ? 2 : 1)) !== 0;
  const cos = cosAt(b.y);
  // Never more than the real time left, so the first finish found is the quickest one.
  const left = (leg: number) => {
    const i = leg % 2 ? r.start[leg >> 1] : r.start[(leg >> 1) + 1] - 2;
    return (Math.hypot((r.shape[i] - b.x) * cos, r.shape[i + 1] - b.y) * METRES * 0.999) / r.fastest;
  };
  // The share of the last stretch driven to reach the drop-off, by the way it's entered.
  const share = (leg: number) => (leg % 2 ? 1 - b.part : b.part);

  const best = new Float64Array(r.head.length).fill(Infinity);
  const before = new Int32Array(r.head.length).fill(-1);
  const queue = new Queue();
  let total = Infinity;
  let last = -1; // the leg before the final one; -1 when it's all on one stretch
  let final = -1;

  for (const leg of [a.e * 2, a.e * 2 + 1]) {
    if (!can(leg)) continue;
    const gone = leg % 2 ? 1 - a.part : a.part;
    if (a.e === b.e && share(leg) >= gone) {
      const cost = (share(leg) - gone) * r.cost[a.e];
      if (cost < total) [total, last, final] = [cost, -1, leg];
    }
    best[leg] = (1 - gone) * r.cost[a.e];
    queue.push(best[leg] + left(leg), leg);
  }
  const done = new Uint8Array(r.head.length);
  while (queue.size && queue.lowest < total) {
    const leg = queue.pop();
    if (done[leg]) continue;
    done[leg] = 1;
    const v = r.head[leg];
    const only = r.first[v + 1] - r.first[v] === 1; // a dead end, where turning round is the only way out
    for (let i = r.first[v]; i < r.first[v + 1]; i++) {
      const to = r.next[i];
      if (to >> 1 === leg >> 1 && !only) continue;
      if (r.banned.size && r.banned.has(legPair(leg, to))) continue;
      const reach = best[leg] + turnDelay(r, leg, to);
      if (to >> 1 === b.e) {
        const cost = reach + share(to) * r.cost[b.e];
        if (cost < total) [total, last, final] = [cost, leg, to];
      }
      const cost = reach + r.cost[to >> 1];
      if (cost < best[to]) {
        best[to] = cost;
        before[to] = leg;
        queue.push(cost + left(to), to);
      }
    }
  }
  if (final < 0) return null;

  // Walk back from the drop-off to list the legs, then read off the distance, the time and the line.
  const legs = [final];
  if (last >= 0) for (let leg = last; leg >= 0; leg = before[leg]) legs.push(leg);
  legs.reverse();
  let metres = 0;
  let seconds = 0;
  const line: Point[] = [[a.x, a.y]];
  legs.forEach((leg, n) => {
    const e = leg >> 1;
    const start = n === 0 ? (leg % 2 ? 1 - a.part : a.part) : 0;
    const end = n === legs.length - 1 ? share(leg) : 1;
    metres += (end - start) * r.metres[e];
    seconds += (end - start) * r.seconds[e] + (n ? turnDelay(r, legs[n - 1], leg) : 0);
    // Shape points strictly between where this leg starts and ends.
    let lo = r.start[e];
    let hi = r.start[e + 1] - 2;
    if (n === 0) {
      if (leg % 2) hi = a.after;
      else lo = a.after + 2;
    }
    if (n === legs.length - 1) {
      if (leg % 2) lo = b.after + 2;
      else hi = b.after;
    }
    if (leg % 2) for (let i = hi; i >= lo; i -= 2) line.push([r.shape[i], r.shape[i + 1]]);
    else for (let i = lo; i <= hi; i += 2) line.push([r.shape[i], r.shape[i + 1]]);
  });
  line.push([b.x, b.y]);
  const path = line.filter((p, i) => !i || p[0] !== line[i - 1][0] || p[1] !== line[i - 1][1]).map(([x, y]): Point => [x / 1e5, y / 1e5]);
  return { metres, seconds, path, offRoad: [a.away, b.away] };
}
