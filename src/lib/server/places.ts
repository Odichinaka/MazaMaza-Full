// Finds places anywhere in Rivers State by name, and says what a spot on the map is near. No outside service: what people
// search for never leaves our own server. The names come from data/places/rivers.json (OpenStreetMap and Wikidata, collected by
// scripts/build-places.mjs), plus the hand-placed landmarks in lib/data/places.ts.

import { readFile } from "node:fs/promises";
import { PLACES } from "../data/places";
import type { FoundPlace, PlaceKind } from "../types";
import { dataFile } from "./data-file";

type Ring = [lng: number, lat: number][];
interface Entry extends FoundPlace {
  /** Each name it goes by, simplified, and its words. */
  names: { text: string; words: string[] }[];
  areaWords: string[];
  /** Its local government, simplified. */
  local: string;
  /** One of our own landmarks, which are the best-known spots. */
  ours: boolean;
}
interface Index {
  entries: Entry[];
  homes: Entry[];
  locals: [name: string, rings: Ring[]][];
}

const SHORT: Record<string, string> = { rd: "road", st: "street", str: "street", ave: "avenue", av: "avenue", cl: "close", cres: "crescent", exp: "expressway", jnc: "junction", jn: "junction", hosp: "hospital", univ: "university", sch: "school", govt: "government", mkt: "market", ph: "port harcourt", phc: "port harcourt", intl: "international" };

const simple = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => SHORT[w] ?? w)
    .join(" ");
const nameOf = (s: string) => ({ text: simple(s), words: simple(s).split(" ") });
const km = (aLat: number, aLng: number, bLat: number, bLng: number) => Math.hypot((aLng - bLng) * Math.cos((aLat * Math.PI) / 180), aLat - bLat) * 111.195;

async function load(): Promise<Index> {
  const raw = JSON.parse(await readFile(dataFile("places", "rivers.json"), "utf8")) as { locals: Index["locals"]; places: [string, string, string, PlaceKind, string, number, number, 1?][] };
  const entry = (id: string, name: string, alt: string, kind: PlaceKind, area: string, lat: number, lng: number, rough?: 1, ours = false): Entry => ({
    id, name, kind, area, lat, lng, ours, ...(rough && { rough: true }),
    names: [name, ...(alt ? alt.split("; ") : [])].map(nameOf),
    areaWords: simple(area).split(" "),
    local: simple(area.split(", ").at(-1) ?? ""),
  }); // prettier-ignore
  const own = PLACES.map((p) => entry(p.id, p.name, "", "spot", p.area, p.lat, p.lng, undefined, true));
  // Our own landmarks win over the map's copy of the same one: airport trips, for one, go by its id.
  const rest = raw.places.map((p) => entry(...p)).filter((e) => !own.some((o) => o.names[0].text === e.names[0].text && km(o.lat, o.lng, e.lat, e.lng) < 1.5));
  return { entries: [...own, ...rest], homes: rest.filter((e) => e.kind !== "spot" && e.kind !== "road" && !e.rough), locals: raw.locals };
}

let index: Promise<Index> | null = null;
const loaded = () =>
  (index ??= load().catch((e) => {
    index = null; // try again next time
    throw e;
  }));

/** Whether two words are the same but for `most` slips: a letter wrong, missing, extra, or two swapped. */
function closeTo(a: string, b: string, most: number) {
  if (Math.abs(a.length - b.length) > most) return false;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > most) return false;
    [before, row] = [row, next];
  }
  return row[b.length] <= most;
}

/** How well a typed word matches a word on the map, 0 to 1. */
function wordScore(typed: string, word: string, loose: boolean) {
  if (word === typed) return 1;
  if (word.startsWith(typed)) return 0.75 + 0.2 * (typed.length / word.length);
  if (typed.length >= 3 && word.includes(typed)) return 0.5;
  // Short words are too easily mistaken: "mile" isn't "mill", nor "line" "life".
  if (!loose || typed.length < 5 || typed[0] !== word[0]) return 0;
  return closeTo(typed, word.slice(0, typed.length + 1), 1) || closeTo(typed, word, typed.length >= 6 ? 2 : 1) ? 0.45 : 0;
}

const WEIGHT: Record<PlaceKind, number> = { town: 0.35, area: 0.25, village: 0.2, spot: 0.1, road: 0.05 };

/** With `some`, matching only part of what was typed still counts, for less. */
function scoreOf(e: Entry, text: string, typed: string[], loose: boolean, some: boolean) {
  let best = 0;
  for (const n of e.names) {
    let sum = 0;
    let named = 0;
    let all = true;
    for (const t of typed) {
      const inName = Math.max(...n.words.map((w) => wordScore(t, w, loose)));
      const inArea = Math.max(...e.areaWords.map((w) => wordScore(t, w, false))) * 0.5;
      if (inName > 0) named++;
      if (!inName && !inArea && !some) {
        all = false;
        break;
      }
      sum += Math.max(inName, inArea);
    }
    if (!all || !sum) continue;
    // Spaces are a matter of taste: "rumu ola" and "rumuola" are the same place.
    const whole = n.text === text ? 1 : n.text.startsWith(text) ? 0.4 : 0;
    best = Math.max(best, sum / typed.length + whole + (named ? 0.2 : 0));
  }
  // A local government's name brings up its towns, then its villages.
  if (e.local === text && (e.kind === "town" || e.kind === "village")) best = Math.max(best, e.kind === "town" ? 1.7 : 1.5);
  const joined = text.replaceAll(" ", "");
  if (joined.length >= 5) for (const n of e.names) if (n.text.replaceAll(" ", "").startsWith(joined)) best = Math.max(best, 1.4);
  return best;
}

/** Places whose name (or whose town) matches what someone typed, best first. Nearer the pickup wins between equals. */
export async function findPlaces(query: string, near: { lat: number; lng: number }, most = 15): Promise<FoundPlace[]> {
  const text = simple(query);
  if (!text) return [];
  const typed = text.split(" ").slice(0, 8);
  const { entries } = await loaded();
  const look = (loose: boolean, some = false) =>
    entries
      .map((e) => ({ e, s: scoreOf(e, text, typed, loose, some) }))
      .filter((x) => x.s > 0)
      .map(({ e, s }) => ({ e, s: s + WEIGHT[e.kind] + (e.ours ? 0.4 : 0) - Math.min(0.3, km(e.lat, e.lng, near.lat, near.lng) / 250) }))
      .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name));
  let hits = look(false);
  // Few or no matches: allow for a slip or a different spelling.
  if (hits.length < 4) {
    const seen = new Set(hits.map((h) => h.e.id));
    hits = [...hits, ...look(true).filter((h) => !seen.has(h.e.id))];
  }
  // Still nothing: "market omoku" at least finds the town of Omoku. Anything looser would only be a guess.
  if (!hits.length && typed.length > 1) hits = look(false, true).filter(({ e }) => e.kind !== "spot" && e.kind !== "road" && e.names.some((n) => typed.some((t) => t.length >= 4 && n.words[0] === t)));
  return hits.slice(0, most).map(({ e: { id, name, kind, area, lat, lng, rough } }) => ({ id, name, kind, area, lat, lng, ...(rough && { rough }) }));
}

/** The nearest town or village to a spot, how far off it is, and the local government it's in. */
export async function whereIs(lat: number, lng: number): Promise<{ near?: string; km?: number; local?: string }> {
  const { homes, locals } = await loaded();
  const inside = (rings: Ring[]) => {
    let on = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > lat !== r[j][1] > lat && lng < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
    return on;
  };
  const local = locals.find(([, rings]) => inside(rings))?.[0];
  let best: { near: string; km: number } | null = null;
  for (const h of homes) {
    const d = km(lat, lng, h.lat, h.lng);
    if (!best || d < best.km) best = { near: h.name, km: d };
  }
  return { ...(best && { near: best.near, km: Math.round(best.km * 10) / 10 }), local };
}
