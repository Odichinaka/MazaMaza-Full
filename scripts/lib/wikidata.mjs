// Towns, villages, city areas and markets that OpenStreetMap doesn't have, from Wikidata (public domain).
// Its positions vary: some are exact, some were guessed or copied from the middle of the local government. So the clearly
// bad ones are dropped, and each of the rest is "proven" only if something else backs it up. The others are marked rough,
// and the app asks people to confirm those on the map.
//
// How well that works, measured in December 2026 on places both maps know: within 2 km for 84% of everything Wikidata has,
// 89% after the bad ones are dropped, and 96% where OpenStreetMap also shows 20 or more buildings.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ask } from "./osm.mjs";

const SETTLED = /(^|\/)(human settlement|village|town|community|city|neighbou?rhood|suburb|quarter|hamlet)(\/|$)/;
const NOT_A_PLACE = /\b(tribe|kingdom|clan|walls|post office|foundation|organi[sz]ation|trust|square|birthrights|agbegbe|better land)\b|\b(road|street|avenue|close)$/i;
/** One city, so a place is often filed under the wrong half of it. */
const CITY = ["Port Harcourt", "Obio/Akpor"];
/** Entries that are wrong however they're checked, and why. */
const WRONG = {
  Bunu: "a village in Tai, shown in the middle of the city",
  "New Calabar": "a river",
  Abua: "in Ahoada East, when the town is in Abua/Odual (OpenStreetMap has it)",
  Tombia: "out by the sea, when the town is up near Buguma",
};
const PROOF_BUILDINGS = 20;
const PROOF_KM = 1.5;

async function download(box, folder) {
  const file = folder && path.join(folder, "wikidata.json");
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const [w, s, e, n] = box;
  const q = `SELECT ?i ?iLabel ?lat ?lng (GROUP_CONCAT(DISTINCT ?tl; separator="/") AS ?types) (GROUP_CONCAT(DISTINCT ?al; separator="; ") AS ?alts) (GROUP_CONCAT(DISTINCT ?pl; separator=" ") AS ?within) WHERE {
    SERVICE wikibase:box { ?i wdt:P625 ?c . bd:serviceParam wikibase:cornerSouthWest "Point(${w} ${s})"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "Point(${e} ${n})"^^geo:wktLiteral . }
    ?i p:P625/psv:P625 ?v . ?v wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lng .
    OPTIONAL { ?i wdt:P31 ?t . ?t rdfs:label ?tl . FILTER(LANG(?tl)="en") }
    OPTIONAL { ?i skos:altLabel ?al . FILTER(LANG(?al)="en") }
    OPTIONAL { ?i wdt:P131 ?p . ?p rdfs:label ?pl . FILTER(LANG(?pl)="en") }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } GROUP BY ?i ?iLabel ?lat ?lng`;
  const res = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), { headers: { "User-Agent": "road-data-build/1.0", Accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}. Try again in a few minutes.`);
  const out = (await res.json()).results.bindings.map((b) => ({ id: b.i.value.split("/").pop(), name: b.iLabel.value, lat: Number(b.lat.value), lng: Number(b.lng.value), types: b.types.value, alts: b.alts.value, within: b.within.value }));
  if (file) writeFileSync(file, JSON.stringify(out));
  return out;
}

/** How many buildings OpenStreetMap shows within 400 m of each spot. */
async function buildings(spots, folder) {
  const out = [];
  for (let i = 0; i < spots.length; i += 80) {
    const part = spots.slice(i, i + 80);
    const q = `[out:json][timeout:90];${part.map((p) => `way["building"](around:400,${p.lat.toFixed(5)},${p.lng.toFixed(5)});out count;`).join("")}`;
    const data = await ask(`buildings-${createHash("sha1").update(q).digest("hex").slice(0, 8)}`, q, folder);
    out.push(...data.elements.map((e) => Number(e.tags.total)));
  }
  if (out.length !== spots.length) throw new Error("OpenStreetMap left out some building counts.");
  return out;
}

/** Same name, give or take a letter or two: "Sakpenwa" and "Saakpenwa". */
export function alike(a, b) {
  const most = Math.min(a.length, b.length) >= 7 ? 2 : Math.min(a.length, b.length) >= 5 ? 1 : 0;
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce((next, v, j) => (j ? [...next, Math.min(v + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))] : [i]), []);
  return row[b.length] <= most;
}

/**
 * Adds to `kept` what it's missing, and the other spellings of what it has.
 * `mentions` is everything on OpenStreetMap with a name, for backing up a position.
 */
export async function addFromWikidata({ kept, mentions, box, localOf, locals, key, tidyName, metres, folder }) {
  const all = (await download(box, folder)).filter((x) => !/^Q\d+$/.test(x.name)).map((x) => ({ ...x, local: localOf(x.lng, x.lat) })).filter((x) => x.local);
  const km = (a, b) => metres(a, b) / 1000;
  const elsewhere = (x) => / State\b/.test(x.within) && !/Rivers State/.test(x.within);
  const title = (s) => tidyName(s.replace(/,.*$/, "").replace(/\s+\(\w+\)$/, "").replace(/\s+(community|port harcourt|rivers state)\.?$/i, "").replace(/\s*-\s*/g, "-").replace(/[.\s]+$/, "")).replace(/^D-line$/, "D-Line");
  /** For comparing: "Ikuru town" is Ikuru. */
  const bare = (s) => key(s).replace(/ (town|village|community)$/, "");
  const near = (v, step) => Math.abs(v / step - Math.round(v / step)) * step < 2e-5;
  const rounded = (v) => near(v, 0.01) || near(v, 1 / 60);

  const isWard = (x) => /ward of/.test(x.types) && CITY.includes(x.local) && !/\/| (two|three|\d+)$/i.test(x.name);
  const isMarket = (x) => /(^|\/)market(\/|$)/.test(x.types) && /market/i.test(x.name) && !/mile (1|3|one|three)/i.test(x.name) && !elsewhere(x);
  const settled = all.filter((x) => (SETTLED.test(x.types) || isWard(x)) && !/government area/.test(x.types) && !elsewhere(x)).map((x) => ({ ...x, title: title(x.name).replace(/^RV\//, "") })).filter((x) => !NOT_A_PLACE.test(x.title) && !NOT_A_PLACE.test(x.name) && !WRONG[x.title]);
  const cell = (x) => `${x.lat.toFixed(3)},${x.lng.toFixed(3)}`;
  const sharing = new Map();
  for (const x of settled) {
    const there = sharing.get(cell(x)) ?? new Set();
    // Two spellings of one name are still one place.
    if (![...there].some((n) => alike(n, bare(x.title)))) there.add(bare(x.title));
    sharing.set(cell(x), there);
  }
  const wrongLocal = (x) => {
    const said = locals.filter((l) => key(x.within).includes(key(l)));
    return said.length && !said.includes(x.local) && !(CITY.includes(x.local) && said.some((l) => CITY.includes(l)));
  };
  // Several villages on one spot means the spot is only a stand-in for all of them.
  const usable = settled.filter((x) => sharing.get(cell(x)).size === 1 && !(rounded(x.lat) && rounded(x.lng)) && !wrongLocal(x));

  const homes = kept.filter((k) => ["town", "area", "village"].includes(k.kind));
  const namesOf = (k) => [k.name, ...k.alt].map(bare);
  const counts = await buildings(usable, folder);
  const others = [...mentions, ...all.filter((x) => !settled.some((s) => s.id === x.id) && !/ward of|government area/.test(x.types))].map((m) => ({ ...m, k: ` ${key(m.name)} ` }));
  const candidates = usable.map((x, i) => {
    const same = others.filter((m) => m.k.includes(` ${bare(x.title)} `));
    const backed = same.filter((m) => km(m, x) < PROOF_KM).length;
    // Roads are named after where they lead, so only other things count against a position.
    const far = same.filter((m) => !m.road && km(m, x) >= 4).length;
    // In the city there are buildings everywhere, so there they only back up a place filed under the right half of it.
    const city = CITY.includes(x.local);
    const stated = locals.some((l) => l === x.local && key(x.within).includes(key(l)));
    return { ...x, backed, far, buildings: counts[i], built: stated && counts[i] >= PROOF_BUILDINGS, proven: backed > 0 || (counts[i] >= PROOF_BUILDINGS && !isWard(x) && (!city || stated)) };
  });
  candidates.sort((a, b) => Number(b.backed > 0) - Number(a.backed > 0) || b.buildings - a.buildings || a.id.localeCompare(b.id));

  const added = [];
  const doubtful = [];
  let spellings = 0;
  for (const x of candidates) {
    const mine = bare(x.title);
    if ([...homes, ...added].some((k) => namesOf(k).includes(mine) && (k.local === x.local || km(k, x) < 5))) continue;
    // The same name in another part of the state: two places, or one of them in the wrong spot. Only real proof settles it.
    const rival = [...homes, ...added].some((k) => namesOf(k).includes(mine));
    // Oil wells and junctions are often named after a town that's a way off, so homes in the right local government still count.
    const contested = x.backed <= x.far && x.far >= 3;
    if ((x.backed <= x.far && rival) || (contested && !x.built)) {
      doubtful.push(x.title);
      continue;
    }
    const twin = [...homes, ...added].find((k) => km(k, x) < 2.5 && namesOf(k).some((n) => alike(n, mine)));
    if (twin) {
      twin.alt.push(x.title);
      spellings++;
      continue;
    }
    if (isWard(x) && !x.proven) continue;
    const alt = x.alts.split("; ").filter((a) => a && bare(a) !== mine && !/port harcourt|rivers/i.test(a)).map(tidyName);
    const [name, ...also] = x.title.split("/");
    added.push({ id: `wd-${x.id}`, name, alt: [...also, ...alt], kind: CITY.includes(x.local) ? "area" : "village", big: false, lat: x.lat, lng: x.lng, local: x.local, rough: !x.proven || contested });
  }
  const spots = kept.filter((k) => k.kind === "spot");
  const markets = [];
  for (const x of all.filter(isMarket)) {
    const name = title(x.name.replace(/\s*,\s*/g, " ")).replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/-Abuloma$/, "");
    // "Elele Market" 15 km from Elele isn't there.
    const town = [...homes, ...added].filter((k) => k.name.length > 3 && ` ${key(name)} `.includes(` ${bare(k.name)} `));
    if (town.length && Math.min(...town.map((k) => km(k, x))) > 4) {
      doubtful.push(name);
      continue;
    }
    if ([...spots, ...markets].some((k) => km(k, x) < 1.5 && alike(key(k.name), key(name)))) continue;
    markets.push({ id: `wd-${x.id}`, name, alt: [], kind: "spot", big: false, lat: x.lat, lng: x.lng, local: x.local, rough: true });
  }
  kept.push(...added, ...markets);
  console.log(`Wikidata: ${added.length} places added (${added.filter((a) => a.rough).length} rough), ${markets.length} markets, ${spellings} other spellings. Left out: ${settled.length - usable.length} with a bad position, and ${doubtful.length} in doubt: ${doubtful.join(", ")}.`);
}
