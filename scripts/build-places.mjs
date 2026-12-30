// Works out where Maza-Maza covers and what people can search for, from OpenStreetMap, with the places it's missing from
// Wikidata:
//   src/lib/data/rivers.json   the outline of Rivers State (for "is this pickup in our area?") and its local governments
//   data/places/rivers.json    every named town, village, landmark, business and road, for src/lib/server/places.ts
// Run `npm run places` every few months, then `npm run roads`, and commit the files. To cover another state, change STATE.
// Pass a folder to keep the raw downloads there and reuse them: `npm run places -- some-folder`.
//
// Map data © OpenStreetMap contributors, under the Open Database Licence (see data/places/README.md).

import { writeFileSync } from "node:fs";
import { ask, inside, rings, simplify } from "./lib/osm.mjs";
import { addFromWikidata } from "./lib/wikidata.mjs";

const STATE = "NG-RI";
const folder = process.argv[2];
const area = `area["ISO3166-2"="${STATE}"]->.s;`;
/** Local governments as people write them, where OpenStreetMap's spelling differs. */
const TIDY = { "Port-Harcourt": "Port Harcourt", "Ogu Bolo": "Ogu/Bolo", Omumma: "Omuma", "Akuku Toru": "Akuku-Toru", Emuoha: "Emohua" };
/**
 * Well-known spots neither map has right. Mile 3: news reports put the market on Ikwerre Road, and businesses give their
 * address as Mile 3, UST Roundabout, Ikwerre Road. Rough, so people confirm the market or the park on the map.
 */
const BY_HAND = [{ id: "mile3", name: "Mile 3", alt: ["Mile Three", "Mile 3 Market", "Mile 3 Park", "Mile 3 Diobu"], kind: "area", big: false, lat: 4.8047, lng: 6.9893, local: "Port Harcourt", rough: true }];

const state = await ask("state", `[out:json][timeout:90];relation["ISO3166-2"="${STATE}"]["boundary"="administrative"];out geom;`, folder);
const lga = await ask("lga", `[out:json][timeout:90];${area}relation["boundary"="administrative"]["admin_level"="6"](area.s);out geom;`, folder);
const settled = await ask("places", `[out:json][timeout:90];${area}nwr["place"]["name"](area.s);out center tags;`, folder);
const KEYS = ["amenity", "shop", "tourism", "leisure", "office", "highway", "landuse", "aeroway", "healthcare", "historic", "man_made", "public_transport", "railway", "junction", "craft", "building", "industrial"];
const named = await ask("named", `[out:json][timeout:90];${area}(${KEYS.map((k) => `nwr["name"]["${k}"](area.s);`).join("")});out center tags;`, folder);

const round = (n, d = 5) => Number(n.toFixed(d));
const outline = rings(state.elements[0]).map((r) => simplify(r.slice(0, -1), 60)).map((r) => r.map(([x, y]) => [round(x, 4), round(y, 4)]));
const locals = lga.elements.map((e) => ({ name: TIDY[e.tags.name] ?? e.tags.name, rings: rings(e) })).sort((a, b) => a.name.localeCompare(b.name));
const localOf = (x, y) => locals.find((l) => inside(l.rings, x, y))?.name;

// ---------- What each thing is, or null to leave it out ----------
const SETTLED = { city: "town", town: "town", village: "village", hamlet: "village", locality: "village", suburb: "area", neighbourhood: "area", quarter: "area", square: "spot" };
// People's homes and unnamed-in-all-but-name buildings aren't places to search for.
const PUBLIC_BUILDING = /^(church|cathedral|chapel|mosque|temple|religious|school|kindergarten|college|university|hospital|hotel|commercial|retail|supermarket|office|public|civic|government|stadium|train_station|transportation|industrial|warehouse)$/;
const DULL = /^(the )?((shops?|stores?|self.?contain(ed)?|(staff|boys?|senior staff|junior staff) quarters?|walk ?way|tank|hostel|church|school|market|toilets?|house|building|compound|gate|security( post)?|car ?park|parking|field|playground|block|hall|lodge|office|office block|classrooms?|store ?room|generator( house)?|apartments?|flats?|unnamed|unknown|test)( ?[a-z]?\d*)?|block [a-z0-9]+|\d+)$/i;
const HOMES = /('s|s') (house|home|residence|compound|apartment|villa|lodge|tenant|building)\b|\b(tenant house|residence of|family (house|compound))\b|\bcompound\b/i;
function kindOf(t) {
  // An estate or staff quarters is somewhere to go, but not what people call the area around it.
  if (t.place) return /\b(quarters|cemetery|estate)\b/i.test(t.name) ? "spot" : (SETTLED[t.place] ?? null);
  if (t.highway) return /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)$/.test(t.highway) ? "road" : /^(bus_stop|services|rest_area)$/.test(t.highway) || t.junction ? "spot" : null;
  if (t.man_made && !t.amenity && !t.office && t.man_made !== "works") return null;
  if (/^(grave_yard|parking|parking_space|toilets|waste|bench|drinking_water|shelter)$/.test(t.amenity ?? "")) return null;
  if (KEYS.slice(0, 5).some((k) => t[k]) || t.aeroway || t.healthcare || t.historic || t.public_transport || t.railway || t.junction || t.craft || t.industrial) return "spot";
  if (t.landuse) return /^(residential|industrial|commercial|retail|education|religious|port)$/.test(t.landuse) ? "spot" : null;
  return PUBLIC_BUILDING.test(t.building ?? "") ? "spot" : null;
}

const key = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const tidyName = (s) => {
  const one = s.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  return one === one.toLowerCase() || (one === one.toUpperCase() && one.length > 6) ? one.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : one;
};
const metres = (a, b) => Math.hypot((a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat) * 111_195;

/** On OpenStreetMap, but wrong. Woji: there's one in Diobu too, 7 km from Woji Town Hall and everything else with the name. */
const WRONG = ["osm-n501513532"];

const found = [];
for (const e of [...settled.elements, ...named.elements]) {
  const t = e.tags;
  const kind = kindOf(t);
  const [first, ...rest] = t.name.split(";").map(tidyName);
  if (!kind || first.length < 3 || DULL.test(first) || (kind === "spot" && HOMES.test(first))) continue;
  const lat = round(e.lat ?? e.center.lat);
  const lng = round(e.lon ?? e.center.lon);
  const local = localOf(lng, lat);
  if (!local || WRONG.includes(`osm-${e.type[0]}${e.id}`)) continue;
  const alts = [...rest, ...[t.alt_name, t.old_name, t.official_name, t.short_name, t.loc_name, t["name:en"]].flatMap((v) => v?.split(";") ?? [])].map(tidyName);
  found.push({ id: `osm-${e.type[0]}${e.id}`, name: first, alt: [...new Set(alts)].filter((a) => key(a) !== key(first)), kind, big: /^(city|town)$/.test(t.place ?? ""), lat, lng, local });
}

// ---------- One entry for each place: a road is many pieces, and a landmark is often drawn twice ----------
const RANK = { town: 0, area: 1, village: 2, spot: 3, road: 4 };
const NEAR = { town: 3000, area: 1500, village: 1500, spot: 300, road: 15_000 };
// "Road 2" and "First Avenue" turn up in every estate, so only pieces right beside each other are the same one.
const reach = (f) => (f.kind === "road" && /\d|\b(first|second|third|fourth|fifth|main|church|school|market)\b/i.test(f.name) ? 800 : NEAR[f.kind]);
found.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
const kept = [];
const byName = new Map();
for (const f of found) {
  const same = byName.get(key(f.name)) ?? [];
  const twin = same.find((o) => (o.kind === f.kind || (o.kind !== "road" && f.kind !== "road")) && metres(o, f) < Math.max(reach(o), reach(f)));
  if (twin) {
    (twin.parts ??= [{ lat: twin.lat, lng: twin.lng }]).push({ lat: f.lat, lng: f.lng });
    continue;
  }
  byName.set(key(f.name), [...same, f]);
  kept.push(f);
}
// A road's pin goes on the piece nearest its middle, so it's still on the road.
for (const r of kept) {
  if (r.kind !== "road" || !r.parts) continue;
  const mid = { lat: r.parts.reduce((s, p) => s + p.lat, 0) / r.parts.length, lng: r.parts.reduce((s, p) => s + p.lng, 0) / r.parts.length };
  const best = r.parts.reduce((a, b) => (metres(b, mid) < metres(a, mid) ? b : a));
  [r.lat, r.lng] = [best.lat, best.lng];
}

const [xs, ys] = [0, 1].map((i) => outline.flat().map((p) => p[i]));
const mentions = named.elements.map((e) => ({ name: e.tags.name, lat: e.lat ?? e.center.lat, lng: e.lon ?? e.center.lon, road: !!e.tags.highway }));
kept.push(...BY_HAND);
await addFromWikidata({ kept, mentions, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], localOf, locals: locals.map((l) => l.name), key, tidyName, metres, folder });

// ---------- Where it is, in words: the town or village it's in, then the local government ----------
const homes = kept.filter((k) => ["town", "area", "village"].includes(k.kind) && !k.rough);
for (const k of kept) {
  const near = homes.includes(k) || (k.rough && k.kind !== "spot") ? null : homes.map((h) => ({ h, m: metres(h, k) })).sort((a, b) => a.m - b.m)[0];
  k.area = near && near.m < 4000 && key(near.h.name) !== key(k.local) && !key(k.name).includes(key(near.h.name)) ? `${near.h.name}, ${k.local}` : k.local;
}
kept.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

const line = (v) => JSON.stringify(v);
writeFileSync(new URL("../src/lib/data/rivers.json", import.meta.url), `{\n  "locals": ${line(locals.map((l) => l.name))},\n  "outline": ${line(outline)}\n}\n`);
const shapes = locals.map((l) => [l.name, l.rings.map((r) => simplify(r.slice(0, -1), 80).map(([x, y]) => [round(x, 4), round(y, 4)]))]);
writeFileSync(new URL("../data/places/rivers.json", import.meta.url), `{"locals":[\n${shapes.map(line).join(",\n")}\n],"places":[\n${kept.map((k) => line([k.id, k.name, k.alt.join("; "), k.kind, k.area, round(k.lat), round(k.lng), ...(k.rough ? [1] : [])])).join(",\n")}\n]}\n`);
const count = (k) => kept.filter((x) => x.kind === k).length;
console.log(`${locals.length} local governments. ${count("town")} towns, ${count("area")} areas, ${count("village")} villages, ${count("spot")} landmarks, ${count("road")} roads. Outline: ${outline.flat().length} points.`);
