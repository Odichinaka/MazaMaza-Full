// Packs the area's roads into data/roads/port-harcourt.bin, which src/lib/server/roads.ts uses to work out routes.
// Run `npm run roads` every few months to pick up new roads, then commit the file. To cover another city, change BOX.
// Pass a file name to keep the raw download there and reuse it next time: `npm run roads -- raw.json.gz`.
//
// Road data © OpenStreetMap contributors, under the Open Database Licence (see data/roads/README.md).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants, gunzipSync, gzipSync } from "node:zlib";

const BOX = "4.45,6.55,5.20,7.45"; // south, west, north, east: the city, about 40 km around it, and the airport
const OUT = new URL("../data/roads/port-harcourt.bin", import.meta.url);
const HOSTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

// Empty-road speeds in km/h, the same ones OSRM uses for cars.
const SPEED = {
  motorway: 90, motorway_link: 45, trunk: 85, trunk_link: 40, primary: 65, primary_link: 30, secondary: 55, secondary_link: 25,
  tertiary: 40, tertiary_link: 20, unclassified: 25, residential: 25, living_street: 10, service: 15,
}; // prettier-ignore
const SURFACE = { cement: 80, compacted: 80, fine_gravel: 80, paving_stones: 60, metal: 60, bricks: 60, grass: 40, wood: 40, sett: 40, grass_paver: 40, gravel: 40, unpaved: 40, ground: 40, dirt: 40, pebblestone: 40, tartan: 40, cobblestone: 30, clay: 30, earth: 20, stone: 20, rocky: 20, sand: 20, mud: 10 }; // prettier-ignore
const BLOCKS = "^(bollard|block|jersey_barrier|debris|log|chain|spikes)$";

async function download() {
  const kinds = Object.keys(SPEED).join("|");
  const q = `[out:json][timeout:90];way["highway"~"^(${kinds})$"](${BOX})->.r;.r out body;node(w.r);out skel qt;node(w.r)["barrier"~"${BLOCKS}"];out ids;relation["restriction"](${BOX});out body;`;
  for (const host of HOSTS) {
    try {
      const res = await fetch(host, { method: "POST", headers: { "User-Agent": "road-data-build/1.0", "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(100_000) });
      if (!res.ok) throw new Error(`answered ${res.status}`);
      return await res.text();
    } catch (e) {
      console.warn(`${new URL(host).host}: ${e.message}`);
    }
  }
  throw new Error("OpenStreetMap didn't answer. Try again in a few minutes.");
}

const cache = process.argv[2];
const raw = cache && existsSync(cache) ? gunzipSync(readFileSync(cache)).toString() : await download();
if (cache && !existsSync(cache)) writeFileSync(cache, gzipSync(raw));
const data = JSON.parse(raw);
if (data.remark) throw new Error(data.remark); // Overpass reports a cut-short answer here.

// ---------- Read ----------
const pos = new Map(); // node id → [lng, lat]
const blocked = new Set();
const ways = [];
const rules = [];
for (const e of data.elements) {
  if (e.type === "node") {
    if (e.lat === undefined) blocked.add(e.id);
    else pos.set(e.id, [e.lon, e.lat]);
  } else if (e.type === "way") ways.push(e);
  else rules.push(e);
}

const first = (t, ...keys) => keys.map((k) => t[k]).find((v) => v !== undefined);
const NO = new Set(["no", "agricultural", "forestry", "emergency", "psv", "bus", "military"]);
const LIMITED = new Set(["private", "destination", "customers", "delivery", "residents"]);

/** Speed, allowed directions and whether it's private, or null for roads cars can't use. */
function readWay(t) {
  const access = first(t, "motorcar", "motor_vehicle", "vehicle", "access");
  if (NO.has(access) || t.area === "yes" || t.impassable === "yes" || t.smoothness === "impassable") return null;
  let speed = SPEED[t.highway];
  const max = /^(\d+)\s*(mph)?/.exec(t.maxspeed ?? "");
  if (max) speed = Number(max[1]) * (max[2] ? 1.609 : 1) * 0.8;
  if (SURFACE[t.surface]) speed = Math.min(speed, SURFACE[t.surface]);
  const oneway = first(t, "oneway:motor_vehicle", "oneway");
  const back = oneway === "-1";
  const single = ["yes", "true", "1"].includes(oneway) || (oneway !== "no" && (t.junction === "roundabout" || t.junction === "circular" || t.highway === "motorway"));
  return { speed: Math.max(5, Math.min(110, speed)), fwd: !back, back: back || !single, limited: LIMITED.has(access) };
}

const metres = ([aLng, aLat], [bLng, bLat]) => {
  const x = (bLng - aLng) * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
  return Math.hypot(x, bLat - aLat) * 111_195;
};

// ---------- Cut the roads into stretches between junctions ----------
const uses = new Map();
const usable = [];
for (const w of ways) {
  const info = readWay(w.tags);
  const nodes = w.nodes.filter((n) => pos.has(n));
  if (!info || nodes.length < 2) continue;
  usable.push({ id: w.id, nodes, info });
  nodes.forEach((n, i) => uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === nodes.length - 1 ? 2 : 1)));
}
let edges = [];
for (const { id, nodes, info } of usable) {
  let from = 0;
  for (let i = 1; i < nodes.length; i++) {
    if (blocked.has(nodes[i])) { from = i + 1; continue; } // prettier-ignore
    if (i <= from || (uses.get(nodes[i]) < 2 && i < nodes.length - 1)) continue;
    const pts = nodes.slice(from, i + 1).map((n) => pos.get(n));
    let m = 0;
    for (let k = 1; k < pts.length; k++) m += metres(pts[k - 1], pts[k]);
    if (!blocked.has(nodes[from])) edges.push({ way: id, a: nodes[from], b: nodes[i], pts, m, ...info });
    from = i;
  }
}

// ---------- Keep the one network where every place can be reached from every other ----------
function mainNetwork(list) {
  const ids = new Map();
  const idOf = (n) => ids.get(n) ?? (ids.set(n, ids.size), ids.size - 1);
  const out = [], into = []; // prettier-ignore
  for (const e of list) {
    const a = idOf(e.a), b = idOf(e.b); // prettier-ignore
    if (e.fwd) { (out[a] ??= []).push(b); (into[b] ??= []).push(a); } // prettier-ignore
    if (e.back) { (out[b] ??= []).push(a); (into[a] ??= []).push(b); } // prettier-ignore
  }
  // Kosaraju: finish order forwards, then sweep backwards.
  const n = ids.size, seen = new Uint8Array(n), order = []; // prettier-ignore
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const stack = [[s, 0]];
    seen[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = out[top[0]]?.[top[1]++];
      if (next === undefined) order.push(stack.pop()[0]);
      else if (!seen[next]) { seen[next] = 1; stack.push([next, 0]); } // prettier-ignore
    }
  }
  const group = new Int32Array(n).fill(-1), sizes = []; // prettier-ignore
  for (const s of order.reverse()) {
    if (group[s] >= 0) continue;
    const g = sizes.push(0) - 1, stack = [s]; // prettier-ignore
    group[s] = g;
    while (stack.length) {
      const v = stack.pop();
      sizes[g]++;
      for (const u of into[v] ?? []) if (group[u] < 0) { group[u] = g; stack.push(u); } // prettier-ignore
    }
  }
  const main = sizes.indexOf(Math.max(...sizes));
  return list.filter((e) => group[ids.get(e.a)] === main && group[ids.get(e.b)] === main);
}
const all = edges.length;
edges = mainNetwork(edges);

/** Drops points that sit within `tol` metres of the line without them (Douglas–Peucker). */
function simplify(pts, tol = 2) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]]; // prettier-ignore
  const cos = Math.cos((a[1] * Math.PI) / 180);
  const bx = (b[0] - a[0]) * cos, by = b[1] - a[1], len = bx * bx + by * by; // prettier-ignore
  let worst = 0, at = 0; // prettier-ignore
  for (let i = 1; i < pts.length - 1; i++) {
    const px = (pts[i][0] - a[0]) * cos, py = pts[i][1] - a[1]; // prettier-ignore
    const t = len ? Math.max(0, Math.min(1, (px * bx + py * by) / len)) : 0;
    const d = Math.hypot(px - bx * t, py - by * t) * 111_195;
    if (d > worst) { worst = d; at = i; } // prettier-ignore
  }
  return worst <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

// ---------- Number the junctions so neighbours sit close together, which packs smaller ----------
const cell = (n) => { const [x, y] = pos.get(n); return Math.floor(y / 0.01) * 1e4 + Math.floor(x / 0.01); }; // prettier-ignore
const nodes = [...new Set(edges.flatMap((e) => [e.a, e.b]))].map((n) => [cell(n), pos.get(n)[0], n]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((p) => p[2]); // prettier-ignore
const num = new Map(nodes.map((n, i) => [n, i]));
edges.sort((p, q) => num.get(p.a) - num.get(q.a) || num.get(p.b) - num.get(q.b));

// ---------- Turn bans ("no left turn" and the like) that sit at a single junction ----------
const at = new Map(); // `${way}@${node}` → directed stretches [leaving node], [arriving at node]
edges.forEach((e, i) => {
  const add = (node, leave, arrive) => {
    const k = `${e.way}@${node}`;
    const v = at.get(k) ?? { leave: [], arrive: [] };
    if (leave >= 0) v.leave.push(leave);
    if (arrive >= 0) v.arrive.push(arrive);
    at.set(k, v);
  };
  add(e.a, e.fwd ? i * 2 : -1, e.back ? i * 2 + 1 : -1);
  add(e.b, e.back ? i * 2 + 1 : -1, e.fwd ? i * 2 : -1);
});
const leaving = new Map();
edges.forEach((e, i) => {
  if (e.fwd) leaving.set(e.a, [...(leaving.get(e.a) ?? []), i * 2]);
  if (e.back) leaving.set(e.b, [...(leaving.get(e.b) ?? []), i * 2 + 1]);
});
const bans = new Set();
for (const r of rules) {
  const member = (role) => r.members.find((m) => m.role === role);
  const via = member("via");
  if (via?.type !== "node" || /motorcar/.test(r.tags.except ?? "")) continue;
  const from = at.get(`${member("from")?.ref}@${via.ref}`)?.arrive ?? [];
  const to = at.get(`${member("to")?.ref}@${via.ref}`)?.leave ?? [];
  if (!from.length || !to.length) continue;
  const only = r.tags.restriction.startsWith("only_");
  for (const f of from) for (const t of only ? leaving.get(via.ref) : to) if (!only || !to.includes(t)) bans.add(`${f},${t}`);
}

// ---------- Write ----------
const bytes = [];
const uint = (n) => { while (n > 127) { bytes.push((n & 127) | 128); n = Math.floor(n / 128); } bytes.push(n); }; // prettier-ignore
const int = (n) => uint(n < 0 ? -n * 2 - 1 : n * 2);
const e5 = (n) => Math.round(n * 1e5);
bytes.push(...Buffer.from("MZR1"));
for (const n of [nodes.length, edges.length, bans.size]) uint(n);
let px = 0, py = 0; // prettier-ignore
for (const n of nodes) {
  const [x, y] = pos.get(n).map(e5); // prettier-ignore
  int(x - px);
  int(y - py);
  [px, py] = [x, y];
}
let pa = 0;
for (const e of edges) {
  const a = num.get(e.a), b = num.get(e.b), mid = simplify(e.pts).slice(1, -1); // prettier-ignore
  uint(a - pa);
  int(b - a);
  uint(Math.round(e.m * 10));
  uint(Math.round(e.speed));
  uint((e.fwd ? 1 : 0) | (e.back ? 2 : 0) | (e.limited ? 4 : 0) | (mid.length << 3));
  let [x, y] = pos.get(e.a).map(e5); // prettier-ignore
  for (const p of mid) {
    const [mx, my] = p.map(e5);
    int(mx - x);
    int(my - y);
    [x, y] = [mx, my];
  }
  pa = a;
}
for (const b of bans) b.split(",").forEach((d) => uint(Number(d)));
const packed = brotliCompressSync(Buffer.from(bytes), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
writeFileSync(OUT, packed);
const km = Math.round(edges.reduce((s, e) => s + e.m, 0) / 1000);
console.log(`${km.toLocaleString("en")} km of road: ${nodes.length} junctions, ${edges.length} of ${all} stretches kept, ${bans.size} banned turns, ${blocked.size} blocked points. ${(packed.length / 1e6).toFixed(2)} MB. Map data from ${data.osm3s?.timestamp_osm_base ?? "unknown date"}.`);
