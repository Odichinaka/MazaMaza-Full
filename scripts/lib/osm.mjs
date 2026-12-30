// Shared by build-places.mjs and build-roads.mjs: asking OpenStreetMap for data, and the shape of the area we cover.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HOSTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

/** Runs an Overpass query. With a folder, keeps the answer there and reuses it next time. */
export async function ask(name, query, folder) {
  const file = folder && path.join(folder, `${name}.json`);
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (const host of [...HOSTS, HOSTS[0]]) {
    try {
      const res = await fetch(host, { method: "POST", headers: { "User-Agent": "road-data-build/1.0", "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(query), signal: AbortSignal.timeout(100_000) });
      if (!res.ok) throw new Error(`answered ${res.status}`);
      const text = await res.text();
      const data = JSON.parse(text);
      if (data.remark) throw new Error(data.remark); // Overpass reports a cut-short answer here.
      if (file) writeFileSync(file, text);
      return data;
    } catch (e) {
      console.warn(`${new URL(host).host}: ${e.message}`);
    }
  }
  throw new Error("OpenStreetMap didn't answer. Try again in a few minutes.");
}

/** The outer rings of a boundary relation, as [lng, lat] points, joined up from its pieces. */
export function rings(relation) {
  const pieces = relation.members.filter((m) => m.type === "way" && m.role !== "inner").map((m) => m.geometry.map((p) => [p.lon, p.lat]));
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const out = [];
  while (pieces.length) {
    const ring = pieces.shift();
    for (let i = 0; i < pieces.length && !same(ring[0], ring.at(-1)); i++) {
      const p = pieces[i];
      if (same(ring.at(-1), p[0])) ring.push(...p.slice(1));
      else if (same(ring.at(-1), p.at(-1))) ring.push(...p.slice(0, -1).reverse());
      else continue;
      pieces.splice(i, 1);
      i = -1;
    }
    if (!same(ring[0], ring.at(-1))) throw new Error("A boundary doesn't close up.");
    out.push(ring);
  }
  return out;
}

export function inside(rs, x, y) {
  let on = false;
  for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
  return on;
}

/** Kilometres from a point to the nearest edge. */
export function edgeKm(rs, x, y) {
  const k = Math.cos((y * Math.PI) / 180);
  let best = Infinity;
  for (const r of rs) {
    for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - x) * k, ay = r[i - 1][1] - y, dx = (r[i][0] - r[i - 1][0]) * k, dy = r[i][1] - r[i - 1][1]; // prettier-ignore
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t));
    }
  }
  return best * 111.195;
}

/** Drops points that sit within `tol` metres of the line without them (Douglas–Peucker). */
export function simplify(pts, tol = 2) {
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

/** Map boxes ("south,west,north,east") that together cover the area and `km` around it, so roads that dip over the border still join up. */
export function boxes(rs, km, step = 0.05) {
  const all = rs.flat();
  const [w, e] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))]; // prettier-ignore
  const [s, n] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))]; // prettier-ignore
  const edge = km / 111 + step;
  const down = (v) => Math.floor((v - edge) / step) * step;
  const out = [];
  for (let y = down(s); y < n + edge; y += step) {
    let from = null;
    for (let x = down(w); x < e + edge + step; x += step) {
      const [cx, cy] = [x + step / 2, y + step / 2];
      const on = inside(rs, cx, cy) || edgeKm(rs, cx, cy) < km;
      if (on && from === null) from = x;
      if (!on && from !== null) {
        out.push([y, from, y + step, x].map((v) => Number(v.toFixed(3))).join(","));
        from = null;
      }
    }
  }
  return out;
}
