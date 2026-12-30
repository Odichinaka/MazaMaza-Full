"use client";

// Keeps the app's store (lib/store.ts) and Firestore in step while someone is signed in.
//
//  • In: live Firestore queries for this person's requests, bids, trips, chat, wallet and profile replace the
//    matching lists in the store. Changes made by the other person also raise the same notifications the
//    screens used to raise themselves ("Tunde accepted ₦2,500", "Your driver has arrived").
//  • Out: when a screen changes the store, the changed records are written back, field by field, within what
//    the security rules allow. Accepting a bid goes to the server instead, which creates the trip.
//
// The screens keep calling the same store actions in both modes; this file is the only thing that knows Firebase.

import type { User } from "firebase/auth";
import { onDisconnect, onValue, ref as rtdbRef, remove as rtdbRemove, set as rtdbSet } from "firebase/database";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  type DocumentChange,
  type DocumentData,
  type DocumentReference,
  type Query,
  type Unsubscribe,
} from "firebase/firestore";
import { distanceBetween, geohashForLocation } from "geofire-common";
import { DEFAULT_SETTINGS, MATCH_KM, MODE_FOR_VEHICLE } from "../config";
import { place } from "../data/places";
import { clock, firstName, naira } from "../format";
import { checkPosition, onFix, startWatching, type Fix } from "../location";
import { setSpot, type Spot } from "../spots";
import { initialData, useStore, when, type Store } from "../store";
import { toast } from "../toasts";
import type { Bid, DayTicket, RideRequest, Settings, Trip, WalletEntry } from "../types";
import { acceptBidOnServer } from "./actions";
import { hasPassword, isAdminUser, onUserChanged, signOutFirebase } from "./auth";
import { startAdminData, stopAdminData } from "./admin-data";
import { firestore, realtimeDb } from "./client";
import { disablePush, enablePush, pushEvent } from "./push-client";
import { PASSWORD_MARKER } from "./env";
import {
  changedFields,
  clean,
  COL,
  decodeApplication,
  decodeBid,
  decodeLiveShare,
  decodeMessage,
  decodeReport,
  decodeRequest,
  decodeTrip,
  DRIVER_LOCATIONS,
  encodeBid,
  encodeRequest,
  omit,
  SETTINGS_DOC,
  type ApplicationDoc,
  type BidDoc,
  type DriverDoc,
  type LiveShareDoc,
  type MessageDoc,
  type ReportDoc,
  type RequestDoc,
  type TripDoc,
  type UserDoc,
} from "./model";

type Coll = "requests" | "bids" | "trips" | "messages" | "reports" | "applications" | "liveShares";
const COLLS: Coll[] = ["requests", "bids", "trips", "messages", "reports", "applications", "liveShares"];
type Item = { id: string } & Record<string, unknown>;

/** How often a working driver's position goes to the Realtime Database. */
const GPS_EVERY_MS = 5000;
/** With no news from the phone for this long, ask it again, so a driver parked and waiting still shows as online. */
const GPS_QUIET_MS = 40_000;
/** Positions vaguer than this (metres) would put the driver in the wrong place, so they aren't shared. */
const GPS_MAX_ERROR_M = 500;
/** Look again at which offers are near once the driver has moved this far. */
const FEED_MOVE_KM = 0.5;

interface Session {
  uid: string;
  admin: boolean;
  unsubs: Map<string, Unsubscribe>;
  /** Per collection, per live query: the records it currently returns. */
  remote: Record<Coll, Map<string, Map<string, Item>>>;
  tripDocs: Map<string, TripDoc>;
  /** Trips accepted on this phone that the server hasn't confirmed yet. */
  pendingTrips: Map<string, Trip>;
  baseline: Partial<Record<Coll, Item[]>>;
  userSlice: string | null;
  userExists: boolean;
  driverSlice: string | null;
  driverDoc: DriverDoc | null;
  settings: string | null;
  primed: Set<string>;
  feedKey: string | null;
  /** Every open offer for the driver's vehicle, near or far, so the list can follow them as they move. */
  feedDocs: DocumentData[];
  feedFix: Fix | null;
  /** Drivers on the customer's current trips, whose positions we're following. */
  following: Map<string, Unsubscribe>;
  lastFix: Fix | null;
  lastGps: number;
  /** Set while the latest position waits its turn to be shared. */
  gpsTimer?: ReturnType<typeof setTimeout>;
  /** Working when we last looked, so starting and stopping are noticed. */
  onDuty: boolean;
  gpsLive: boolean;
  stopStore: () => void;
  stopFix: () => void;
  ready: Promise<void>;
}

let session: Session | null = null;
let applying = false;
let firstAuth: Promise<void> | null = null;

const db = () => firestore();
const ref = (col: string, id: string) => doc(db(), col, id);

/** Applies a change that came from Firestore, so the write-back below doesn't send it straight back. */
function applyRemote(patch: Partial<Store> | ((s: Store) => Partial<Store>)) {
  applying = true;
  try {
    useStore.setState(patch);
  } finally {
    applying = false;
  }
}

/** Runs a write and reports failures. Resolves true once it's saved, so a push can follow it. */
function save(p: Promise<unknown>, what: string): Promise<boolean> {
  return p.then(
    () => true,
    (err: { code?: string; message?: string }) => {
      console.warn(`Couldn't save ${what}:`, err?.code ?? err?.message ?? err);
      // Driver screens only show driver toasts, so say it where the person is.
      const side = typeof location !== "undefined" && location.pathname.startsWith("/driver") ? "driver" : "customer";
      if (err?.code !== "permission-denied") toast(side, "We couldn't save that. Check your connection.");
      return false;
    },
  );
}

const withDeletes = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === undefined ? deleteField() : v]));

const pick = (fields: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(fields).filter(([k]) => keys.includes(k)));

/* ---------- Reading ---------- */

const ORDER: Record<Coll, (a: Item, b: Item) => number> = {
  requests: (a, b) => (b.createdAt as number) - (a.createdAt as number),
  bids: (a, b) => (a.createdAt as number) - (b.createdAt as number),
  trips: (a, b) => (b.createdAt as number) - (a.createdAt as number),
  messages: (a, b) => (a.createdAt as number) - (b.createdAt as number),
  reports: (a, b) => (b.createdAt as number) - (a.createdAt as number),
  applications: (a, b) => (b.submittedAt as number) - (a.submittedAt as number),
  liveShares: (a, b) => (b.startedAt as number) - (a.startedAt as number),
};

/** Rebuilds one list in the store from every live query feeding it. Unchanged records keep their identity. */
function merge(coll: Coll) {
  const s = session;
  if (!s) return;
  const all = new Map<string, Item>();
  for (const m of s.remote[coll].values()) for (const [id, item] of m) all.set(id, item);
  if (coll === "trips") {
    for (const [id, t] of s.pendingTrips) {
      if (all.has(id)) s.pendingTrips.delete(id);
      else all.set(id, t as unknown as Item);
    }
  }
  const current = new Map((useStore.getState()[coll] as unknown as Item[]).map((x) => [x.id, x]));
  const list = [...all.values()].sort(ORDER[coll]).map((x) => {
    const c = current.get(x.id);
    return c && JSON.stringify(c) === JSON.stringify(x) ? c : x;
  });
  applyRemote({ [coll]: list } as Partial<Store>);
  s.baseline[coll] = list;
  if (coll === "trips") {
    refreshGps(useStore.getState());
    followDrivers(useStore.getState());
  }
}

type Changes = DocumentChange<DocumentData>[];

/** Subscribes a live query to a list in the store. `events` sees changes made elsewhere, after the first load. */
function listen(key: string, coll: Coll, q: Query, decode: (d: DocumentData) => Item | null, events?: (changes: Changes, before: Map<string, Item>) => void) {
  const s = session;
  if (!s) return;
  s.unsubs.get(key)?.();
  s.unsubs.set(
    key,
    onSnapshot(
      q,
      (snap) => {
        if (session !== s) return;
        const before = s.remote[coll].get(key) ?? new Map<string, Item>();
        const next = new Map<string, Item>();
        if (key === s.feedKey) {
          s.feedDocs = snap.docs.map((d) => d.data());
          s.feedFix = s.lastFix;
        }
        snap.forEach((d) => {
          const item = decode(d.data());
          if (item) next.set(d.id, item);
        });
        s.remote[coll].set(key, next);
        if (events && s.primed.has(key)) events(snap.docChanges().filter((c) => !c.doc.metadata.hasPendingWrites), before);
        s.primed.add(key);
        merge(coll);
      },
      (err) => console.warn(`Live data (${key}) stopped:`, err.code),
    ),
  );
}

function unlisten(key: string, coll?: Coll) {
  const s = session;
  if (!s) return;
  s.unsubs.get(key)?.();
  s.unsubs.delete(key);
  s.primed.delete(key);
  if (coll && s.remote[coll].delete(key)) merge(coll);
}

const isRemote = (coll: Coll, id: string) => !!session && [...session.remote[coll].values()].some((m) => m.has(id));

/** Offers near the driver. How far each pickup is gets worked out on screen, from where they are (lib/eta.ts). */
function decodeFeedRequest(d: DocumentData): Item | null {
  const s = session;
  if (!s) return null;
  const r = decodeRequest(d as RequestDoc, s.uid);
  if (r.source === "me") return r as unknown as Item;
  const pickup = (d as RequestDoc).pickupPlace;
  if (s.lastFix && pickup && distanceBetween([s.lastFix.lat, s.lastFix.lng], [pickup.lat, pickup.lng]) > MATCH_KM) return null;
  const expired = r.status === "open" && r.expiresAt < Date.now();
  return { ...r, status: expired ? "expired" : r.status } as unknown as Item;
}

/** The driver's first position, or a move across town: offers that are now near come in, ones left behind go. */
function followFeed(fix: Fix) {
  const s = session;
  if (!s?.feedKey) return;
  if (s.feedFix && distanceBetween([s.feedFix.lat, s.feedFix.lng], [fix.lat, fix.lng]) < FEED_MOVE_KM) return;
  s.feedFix = fix;
  s.remote.requests.set(s.feedKey, new Map(s.feedDocs.map(decodeFeedRequest).flatMap((x) => (x ? [[x.id, x] as const] : []))));
  merge("requests");
}

function decodeTripDoc(d: DocumentData): Item | null {
  const s = session;
  if (!s) return null;
  const t = d as TripDoc;
  s.tripDocs.set(t.id, t);
  return decodeTrip(t, s.uid) as unknown as Item;
}

function notice(audience: "customer" | "driver", title: string, href?: string) {
  useStore.getState().notice(audience, title, href);
}

/* ---------- What the other person did ---------- */

function bidEventsForCustomer(changes: Changes) {
  const s = session;
  if (!s) return;
  for (const c of changes) {
    if (c.type === "removed") continue;
    const b = decodeBid(c.doc.data() as BidDoc, s.uid);
    if (b.source === "me" || b.status !== "active") continue;
    notice("customer", `${b.driver.short} ${b.kind === "accept" ? "accepted" : "countered"} ${naira(b.amount)}`, `/ride/request/${b.requestId}`);
  }
}

function bidEventsForDriver(changes: Changes, before: Map<string, Item>) {
  const s = session;
  if (!s) return;
  for (const c of changes) {
    if (c.type !== "modified") continue;
    const b = decodeBid(c.doc.data() as BidDoc, s.uid);
    const old = before.get(b.id) as unknown as Bid | undefined;
    if (!old || old.status === b.status) continue;
    const r = useStore.getState().requests.find((x) => x.id === b.requestId);
    const who = r ? firstName(r.customer.name) : "The customer";
    if (b.status === "lost") toast("driver", `${who} chose another driver.`);
    if (b.status === "declined") toast("driver", `${who} declined your offer.`);
  }
}

function feedEvents(changes: Changes, before: Map<string, Item>) {
  const s = session;
  if (!s) return;
  for (const c of changes) {
    if (c.type === "removed") continue;
    const r = decodeRequest(c.doc.data() as RequestDoc, s.uid);
    if (r.source === "me" || r.status !== "open") continue;
    const old = before.get(r.id) as unknown as RideRequest | undefined;
    if (c.type === "added") toast("driver", `New offer from ${firstName(r.customer.name)}: ${naira(r.offer)}`);
    else if (old && r.offer > old.offer) toast("driver", `${firstName(r.customer.name)} raised their offer to ${naira(r.offer)}`);
  }
}

function tripEvents(changes: Changes, before: Map<string, Item>) {
  const s = session;
  if (!s) return;
  for (const c of changes) {
    if (c.type === "removed") continue;
    const t = decodeTrip(c.doc.data() as TripDoc, s.uid);
    const asDriver = t.driverSource === "me" && t.customerSource !== "me";
    const asCustomer = t.customerSource === "me" && t.driverSource !== "me";
    const driver = firstName(t.driver.name);
    const customer = firstName(t.customer.name);
    const href = asDriver ? `/driver/trip/${t.id}` : `/ride/trip/${t.id}`;

    if (c.type === "added") {
      if (!asDriver || t.stage === "cancelled" || t.stage === "completed") continue;
      if (t.scheduledFor && t.stage === "scheduled") notice("driver", `Scheduled job: ${customer} at ${place(t.pickupId).name}, ${when(t.scheduledFor)}.`, href);
      else
        notice(
          "driver",
          t.nextJob ? `${customer} booked you as your next job at ${naira(t.price)}. Pick up after this drop-off.` : `${customer} chose you at ${naira(t.price)}. Head to pickup.`,
          href,
        );
      continue;
    }

    const old = before.get(t.id) as unknown as Trip | undefined;
    if (!old) continue;
    if (asCustomer && old.stage !== t.stage) {
      const words: Partial<Record<Trip["stage"], string>> = {
        to_pickup: old.stage === "scheduled" ? `${driver} is on the way for your ${clock(t.scheduledFor ?? t.stageAt)} pickup.` : undefined,
        at_pickup: `${driver} has arrived. Look for ${t.driver.vehicle.plate}.`,
        on_trip: "Your trip has started.",
        payment: `You've arrived. Pay ${driver} ${naira(t.price)}.`,
        cancelled: t.cancelledBy === "driver" ? `${driver} cancelled the trip. Send your offer again.` : undefined,
      };
      const text = words[t.stage];
      if (text) notice("customer", text, t.stage === "cancelled" ? "/ride" : href);
    }
    if (asDriver) {
      if (old.stage !== t.stage && t.stage === "cancelled" && t.cancelledBy === "customer") notice("driver", `${customer} cancelled the trip.`);
      if (!old.customerPaid && t.customerPaid) toast("driver", `${customer} says they've paid ${naira(t.price)}.`);
      if (old.rating === undefined && t.rating) toast("driver", `${customer} rated the trip ${t.rating} star${t.rating === 1 ? "" : "s"}.`);
    }
  }
}

function messageEvents(changes: Changes) {
  const s = session;
  if (!s) return;
  for (const c of changes) {
    if (c.type !== "added") continue;
    const m = c.doc.data() as MessageDoc;
    if (m.senderUid === s.uid) continue;
    const trip = s.tripDocs.get(m.tripId);
    const side = trip?.driverUid === s.uid ? "driver" : "customer";
    toast(side, `New message: ${m.body.length > 60 ? `${m.body.slice(0, 57)}…` : m.body}`);
  }
}

/* ---------- Profile, driver record, wallet ---------- */

const userSlice = (st: Store) =>
  JSON.stringify(
    clean({
      name: st.customer.profile.name,
      short: st.customer.profile.short,
      email: st.customer.email,
      phone: st.customer.phone,
      role: st.customer.role,
      faceCheckedAt: st.customer.faceCheckedAt,
      contacts: st.customer.contacts,
      savedPlaces: st.customer.savedPlaces,
      lastOffers: st.customer.lastOffers,
    }),
  );

const driverSlice = (st: Store) =>
  JSON.stringify(
    clean({
      name: st.driver.profile.name,
      short: st.driver.profile.short,
      vehicle: st.driver.profile.vehicle,
      online: st.driver.online,
      status: st.driver.status,
    }),
  );

function listenProfile(s: Session, resolveUser: () => void, resolveDriver: () => void) {
  s.unsubs.set(
    "user",
    onSnapshot(ref(COL.users, s.uid), (snap) => {
      if (session !== s) return;
      const d = snap.data() as UserDoc | undefined;
      s.userExists = snap.exists();
      if (d) {
        applyRemote((st) => ({
          customer: {
            ...st.customer,
            profile: { ...st.customer.profile, id: s.uid, name: d.name ?? "", short: d.short ?? "" },
            email: d.email ?? "",
            phone: d.phone || st.customer.phone,
            role: d.role,
            faceCheckedAt: d.faceCheckedAt,
            contacts: d.contacts ?? [],
            savedPlaces: d.savedPlaces ?? [],
            lastOffers: d.lastOffers ?? {},
          },
          suspended: d.suspended ? [...new Set([...st.suspended, s.uid])] : st.suspended.filter((x) => x !== s.uid),
        }));
      }
      const first = s.userSlice === null;
      s.userSlice = userSlice(useStore.getState());
      // A brand-new account: save what this phone knows (the number, and a name if the person gave one).
      if (first && !d) pushUser(useStore.getState(), true);
      resolveUser();
    }),
  );

  s.unsubs.set(
    "driver",
    onSnapshot(ref(COL.drivers, s.uid), (snap) => {
      if (session !== s) return;
      const d = snap.data() as DriverDoc | undefined;
      const old = s.driverDoc;
      s.driverDoc = d ?? null;
      if (d) {
        applyRemote((st) => ({
          driver: {
            ...st.driver,
            status: d.status,
            online: d.online,
            balance: d.balance ?? 0,
            profile: { id: s.uid, name: d.name, short: d.short, rating: d.rating, ratings: d.ratings, vehicle: d.vehicle, payout: d.payout },
          },
        }));
        if (old && old.status !== d.status) {
          if (d.status === "approved") notice("driver", "You're approved. Top up and buy your first day ticket.", "/driver");
          if (d.status === "rejected") notice("driver", "Your application needs changes.", "/driver");
        }
      }
      const first = s.driverSlice === null;
      s.driverSlice = driverSlice(useStore.getState());
      if (first && !d) pushDriver(useStore.getState(), true);
      refreshFeed(useStore.getState());
      refreshGps(useStore.getState());
      resolveDriver();
    }),
  );

  const wallet = collection(db(), COL.drivers, s.uid, "wallet");
  let walletPrimed = false;
  s.unsubs.set(
    "wallet",
    onSnapshot(query(wallet, orderBy("createdAt", "desc"), limit(100)), (snap) => {
      if (session !== s) return;
      if (walletPrimed) {
        for (const c of snap.docChanges()) {
          const e = c.doc.data() as WalletEntry;
          if (c.type === "added" && e.kind === "top_up") notice("driver", `${naira(e.amount)} added to your wallet.`, "/driver/wallet");
        }
      }
      walletPrimed = true;
      const entries = snap.docs.map((x) => x.data() as WalletEntry);
      applyRemote((st) => ({ driver: { ...st.driver, wallet: entries } }));
    }),
  );
  const tickets = collection(db(), COL.drivers, s.uid, "tickets");
  s.unsubs.set(
    "tickets",
    onSnapshot(query(tickets, orderBy("boughtAt", "desc"), limit(30)), (snap) => {
      if (session !== s) return;
      const list = snap.docs.map((x) => x.data() as DayTicket);
      applyRemote((st) => ({ driver: { ...st.driver, tickets: list } }));
    }),
  );

  s.unsubs.set(
    "settings",
    onSnapshot(ref(COL.config, SETTINGS_DOC), (snap) => {
      if (session !== s) return;
      const settings = { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<Settings> | undefined) };
      applyRemote({ settings });
      s.settings = JSON.stringify(settings);
    }),
  );
}

function pushUser(st: Store, force = false) {
  const s = session;
  if (!s || s.userSlice === null) return;
  const next = userSlice(st);
  if (!force && next === s.userSlice) return;
  const before = JSON.parse(s.userSlice) as Record<string, unknown>;
  const now = JSON.parse(next) as Record<string, unknown>;
  s.userSlice = next;
  if (!s.userExists) {
    s.userExists = true;
    const fresh: UserDoc = { ...(now as unknown as UserDoc), contacts: st.customer.contacts, savedPlaces: st.customer.savedPlaces, lastOffers: st.customer.lastOffers, createdAt: Date.now() };
    save(setDoc(ref(COL.users, s.uid), clean(fresh)), "your account");
    return;
  }
  const changed = changedFields(before, now);
  if (Object.keys(changed).length) save(setDoc(ref(COL.users, s.uid), withDeletes(changed), { merge: true }), "your account");
}

function pushDriver(st: Store, first = false) {
  const s = session;
  if (!s || s.driverSlice === null) return;
  const next = driverSlice(st);
  if (!first && next === s.driverSlice) return;
  const before = JSON.parse(s.driverSlice) as Record<string, unknown>;
  const now = JSON.parse(next) as Record<string, unknown>;
  s.driverSlice = next;
  const target = ref(COL.drivers, s.uid);
  if (!s.driverDoc) {
    // Only people who start the driver application get a driver record.
    if (st.driver.status === "none") return;
    const created: DriverDoc = {
      ...(now as unknown as DriverDoc),
      id: s.uid,
      status: st.driver.status === "pending" ? "pending" : "none",
      online: false,
      updatedAt: Date.now(),
    };
    s.driverDoc = created;
    save(setDoc(target, clean(created)), "your driver profile");
    return;
  }
  const changed = changedFields(before, now);
  const remoteStatus = s.driverDoc.status;
  if ("status" in changed && !(["none", "rejected"].includes(remoteStatus) && changed.status === "pending")) delete changed.status;
  if (Object.keys(changed).length) save(setDoc(target, { ...withDeletes(changed), updatedAt: Date.now() }, { merge: true }), "your driver profile");
}

/** An admin suspended or restored someone: save it on their account. */
function pushSuspended(st: Store, prev: Store) {
  const s = session;
  if (!s?.admin || st.suspended === prev.suspended) return;
  const before = new Set(prev.suspended);
  const after = new Set(st.suspended);
  for (const id of after) if (!before.has(id)) void save(updateDoc(ref(COL.users, id), { suspended: true }), "the suspension");
  for (const id of before) if (!after.has(id)) void save(updateDoc(ref(COL.users, id), { suspended: false }), "the change");
}

function pushSettings(st: Store) {
  const s = session;
  if (!s?.admin || s.settings === null) return;
  const next = JSON.stringify(st.settings);
  if (next === s.settings) return;
  s.settings = next;
  save(setDoc(ref(COL.config, SETTINGS_DOC), st.settings, { merge: true }), "the settings");
}

/** Approved drivers who are online get a live list of open offers for their vehicle. */
function refreshFeed(st: Store) {
  const s = session;
  if (!s) return;
  const on = st.driver.status === "approved" && st.driver.online && s.driverDoc?.status === "approved";
  const mode = MODE_FOR_VEHICLE[st.driver.profile.vehicle.type];
  const key = on ? `feed:${mode}` : null;
  if (key === s.feedKey) return;
  if (s.feedKey) unlisten(s.feedKey, "requests");
  s.feedKey = key;
  s.feedDocs = [];
  s.feedFix = null;
  if (key) {
    listen(
      key,
      "requests",
      query(collection(db(), COL.requests), where("status", "==", "open"), where("mode", "==", mode), orderBy("createdAt", "desc"), limit(50)),
      decodeFeedRequest,
      feedEvents,
    );
  }
}

const ON_THE_ROAD = ["to_pickup", "at_pickup", "on_trip"];

/** Online, or driving someone right now: the times a driver's position is shared. */
const working = (st: Store) =>
  st.driver.status === "approved" && (st.driver.online || st.trips.some((t) => t.driverSource === "me" && ON_THE_ROAD.includes(t.stage)));

/** Starts following this phone when its driver starts work (asking for location if need be), and forgets them when they stop. */
function refreshGps(st: Store) {
  const s = session;
  if (!s) return;
  const was = s.onDuty;
  s.onDuty = working(st);
  if (s.onDuty && !was) {
    startWatching();
    // Location may already have been on, with nothing new to report until they move: share where they are now.
    if (s.lastFix && Date.now() - s.lastFix.at < 60_000) shareDriverPosition(s.lastFix);
    checkPosition();
  } else if (!s.onDuty && s.gpsLive) {
    s.gpsLive = false;
    s.lastGps = 0;
    void rtdbRemove(rtdbRef(realtimeDb(), `${DRIVER_LOCATIONS}/${s.uid}`)).catch(() => {});
  }
}

/** Follows the driver on each of the customer's trips that's under way, for the map and the arrival time. */
function followDrivers(st: Store) {
  const s = session;
  if (!s) return;
  const want = new Set(st.trips.filter((t) => t.customerSource === "me" && t.driverSource !== "me" && ON_THE_ROAD.includes(t.stage)).map((t) => t.driver.id));
  for (const [uid, stop] of s.following) {
    if (want.has(uid)) continue;
    stop();
    s.following.delete(uid);
    setSpot(uid, null);
  }
  for (const uid of want) {
    if (s.following.has(uid)) continue;
    s.following.set(
      uid,
      onValue(
        rtdbRef(realtimeDb(), `${DRIVER_LOCATIONS}/${uid}`),
        // When they drop off (no signal, app closed), the last place we saw them stays, with its age.
        (snap) => snap.exists() && setSpot(uid, snap.val() as Spot),
        (err) => console.warn("Couldn't follow the driver:", err.message),
      ),
    );
  }
}

/** A working driver's position, every few seconds, for live tracking and finding drivers nearby. */
function shareDriverPosition(fix: Fix) {
  const s = session;
  if (!s) return;
  s.lastFix = fix;
  followFeed(fix);
  if (!working(useStore.getState()) || fix.accuracy > GPS_MAX_ERROR_M) return;
  const wait = s.lastGps + GPS_EVERY_MS - Date.now();
  if (wait > 0) {
    // Too soon to send again, but don't drop it: if they stop here, no newer position would follow.
    s.gpsTimer ??= setTimeout(() => {
      s.gpsTimer = undefined;
      if (session === s && s.lastFix) shareDriverPosition(s.lastFix);
    }, wait);
    return;
  }
  s.lastGps = Date.now();
  const spot = rtdbRef(realtimeDb(), `${DRIVER_LOCATIONS}/${s.uid}`);
  if (!s.gpsLive) {
    s.gpsLive = true;
    void onDisconnect(spot).remove().catch(() => {});
  }
  void rtdbSet(spot, { lat: fix.lat, lng: fix.lng, g: geohashForLocation([fix.lat, fix.lng]), at: fix.at, accuracy: Math.round(fix.accuracy) }).catch((err) =>
    console.warn("Couldn't share position:", err?.code ?? err),
  );
}

/* ---------- Writing ---------- */

function create(coll: Coll, item: Item, st: Store) {
  const s = session!;
  switch (coll) {
    case "requests": {
      const r = item as unknown as RideRequest;
      if (r.source === "me") save(setDoc(ref(COL.requests, r.id), encodeRequest(r, s.uid)), "your request");
      return;
    }
    case "bids": {
      const b = item as unknown as Bid;
      const r = st.requests.find((x) => x.id === b.requestId);
      if (b.source === "me" && r) void save(setDoc(ref(COL.bids, b.id), encodeBid(b, s.uid, r.customer.id)), "your offer").then((ok) => ok && pushEvent("bid", b.id));
      return;
    }
    case "trips": {
      const t = item as unknown as Trip;
      if (t.customerSource !== "me" || isRemote("trips", t.id)) return;
      const bid = st.bids.find((b) => b.requestId === t.requestId && b.status === "won");
      if (!bid) return;
      s.pendingTrips.set(t.id, t);
      acceptBidOnServer(bid.id, t.id).catch((err: Error) => {
        if (session !== s) return;
        s.pendingTrips.delete(t.id);
        toast("customer", err.message);
        merge("trips");
        merge("requests");
        merge("bids");
      });
      return;
    }
    case "messages": {
      const m = item as unknown as { id: string; tripId: string; from: string };
      const trip = s.tripDocs.get(m.tripId);
      if (!trip) return;
      const mine = (m.from === "customer" && trip.customerUid === s.uid) || (m.from === "driver" && trip.driverUid === s.uid);
      if (mine) void save(setDoc(ref(COL.messages, m.id), clean({ ...item, senderUid: s.uid, members: trip.members } as MessageDoc)), "your message").then((ok) => ok && pushEvent("message", m.id));
      return;
    }
    case "reports":
      void save(setDoc(ref(COL.reports, item.id), clean({ ...item, fromUid: s.uid } as unknown as ReportDoc)), "your report").then((ok) => ok && item.kind === "sos" && pushEvent("report", item.id));
      return;
    case "applications": {
      if (!item.isMe) return;
      save(setDoc(ref(COL.applications, s.uid), clean({ ...omit(item, "isMe"), id: s.uid, uid: s.uid } as unknown as ApplicationDoc)), "your application");
      return;
    }
    case "liveShares":
      save(setDoc(ref(COL.liveShares, item.id), clean({ ...item, ownerUid: s.uid } as unknown as LiveShareDoc)), "your live location");
      return;
  }
}

function update(coll: Coll, old: Item, item: Item) {
  const s = session!;
  const changed = changedFields(old, item) as Record<string, unknown>;
  if (!Object.keys(changed).length) return;
  const send = (target: DocumentReference, fields: Record<string, unknown>, what: string, after?: () => void) => {
    if (Object.keys(fields).length) void save(updateDoc(target, withDeletes(fields)), what).then((ok) => ok && after?.());
  };
  switch (coll) {
    case "requests": {
      if (item.source !== "me" || !isRemote(coll, item.id)) return;
      const fields = pick(changed, ["offer", "expiresAt", "status"]);
      if ("status" in fields && !["open", "cancelled", "expired"].includes(fields.status as string)) delete fields.status;
      send(ref(COL.requests, item.id), fields, "your request");
      return;
    }
    case "bids": {
      if (!isRemote(coll, item.id)) return;
      if (item.source === "me" && old.status === "active" && item.status === "active") send(ref(COL.bids, item.id), pick(changed, ["kind", "amount", "etaMin", "nextJob", "createdAt"]), "your offer", () => pushEvent("bid", item.id));
      if (item.source !== "me" && old.status === "active" && item.status === "declined") send(ref(COL.bids, item.id), { status: "declined" }, "your answer");
      return;
    }
    case "trips": {
      const trip = s.tripDocs.get(item.id);
      if (!trip || !isRemote(coll, item.id)) return;
      const fixed = ["customer", "driver", "price", "requestId", "createdAt", "mode", "pickupId", "dropId", "nextJob"];
      const fields = Object.fromEntries(Object.entries(changed).filter(([k]) => !fixed.includes(k)));
      if (trip.customerUid !== s.uid) for (const k of ["rating", "tags", "review", "customerPaid"]) delete fields[k];
      if (trip.driverUid !== s.uid) {
        delete fields.driverConfirmedPaid;
        if ("stage" in fields && !["cancelled", "completed"].includes(fields.stage as string)) delete fields.stage;
      }
      const tells = ["stage", "customerPaid", "rating"].some((k) => k in fields);
      send(ref(COL.trips, item.id), fields, "the trip", tells ? () => pushEvent("trip", item.id) : undefined);
      return;
    }
    case "applications": {
      if (!s.admin) return;
      const fields = pick(changed, ["status", "note", "documents"]);
      send(ref(COL.applications, item.id), fields, "the application");
      if ("status" in fields && item.status !== "pending") send(ref(COL.drivers, item.id), { status: item.status }, "the driver's status", () => pushEvent("application", item.id));
      return;
    }
    case "reports":
      if (s.admin) send(ref(COL.reports, item.id), pick(changed, ["status"]), "the report");
      return;
    case "liveShares":
      if (isRemote(coll, item.id)) send(ref(COL.liveShares, item.id), pick(changed, ["until", "stopped", "last"]), "your live location");
      return;
    case "messages":
      return;
  }
}

function remove(coll: Coll, old: Item) {
  if (coll === "bids" && old.source === "me" && old.status === "active" && isRemote(coll, old.id)) save(deleteDoc(ref(COL.bids, old.id)), "your offer");
}

function onStoreChange(st: Store, prev: Store) {
  const s = session;
  if (applying || !s) return;
  if (prev.signedIn && !st.signedIn) {
    void disablePush().finally(() => signOutFirebase());
    return;
  }
  for (const coll of COLLS) {
    const base = s.baseline[coll] ?? [];
    const next = st[coll] as unknown as Item[];
    if (next === base) continue;
    const before = new Map(base.map((x) => [x.id, x]));
    const ids = new Set<string>();
    for (const item of next) {
      ids.add(item.id);
      const old = before.get(item.id);
      if (!old) create(coll, item, st);
      else if (old !== item) update(coll, old, item);
    }
    for (const old of base) if (!ids.has(old.id)) remove(coll, old);
    s.baseline[coll] = next;
  }
  pushUser(st);
  pushDriver(st);
  pushSettings(st);
  pushSuspended(st, prev);
  refreshFeed(st);
  refreshGps(st);
  followDrivers(st);
}

/* ---------- Session ---------- */

function freshFor(uid: string): Partial<Store> {
  const st = useStore.getState();
  const blank = initialData();
  return {
    ...blank,
    // This device's own things carry over: where it has been, whether location was asked, the settings.
    locationAsked: st.locationAsked,
    customPlaces: st.customPlaces,
    settings: st.settings,
    applications: [],
    reports: [],
    customer: { ...blank.customer, draft: st.customer.draft, profile: { ...blank.customer.profile, id: uid } },
    driver: { ...blank.driver, profile: { ...blank.driver.profile, id: uid } },
  };
}

function syncPasswordMarker(user: User) {
  const linked = hasPassword(user);
  const st = useStore.getState();
  if (linked === !!st.customer.password) return;
  applyRemote((x) => ({ customer: { ...x.customer, password: linked ? PASSWORD_MARKER : undefined } }));
}

async function begin(user: User) {
  syncPasswordMarker(user);
  if (session?.uid === user.uid) {
    // A refreshed token can carry a new admin role.
    if (!session.admin && (await isAdminUser())) {
      session.admin = true;
      listenAdmin(session);
    }
    return session.ready;
  }
  end();
  const uid = user.uid;
  const st = useStore.getState();
  if (st.customer.profile.id !== uid) {
    applyRemote(freshFor(uid));
    syncPasswordMarker(user);
  }
  applyRemote((x) => ({
    signedIn: true,
    customer: { ...x.customer, profile: { ...x.customer.profile, id: uid }, phone: x.customer.phone || formatPhone(user.phoneNumber) },
    driver: { ...x.driver, profile: { ...x.driver.profile, id: uid } },
  }));

  let resolveUser!: () => void;
  let resolveDriver!: () => void;
  const ready = Promise.all([new Promise<void>((r) => (resolveUser = r)), new Promise<void>((r) => (resolveDriver = r))]).then(() => {});
  const s: Session = {
    uid,
    admin: false,
    unsubs: new Map(),
    remote: Object.fromEntries(COLLS.map((c) => [c, new Map()])) as Session["remote"],
    tripDocs: new Map(),
    pendingTrips: new Map(),
    baseline: Object.fromEntries(COLLS.map((c) => [c, useStore.getState()[c]])) as Session["baseline"],
    userSlice: null,
    userExists: false,
    driverSlice: null,
    driverDoc: null,
    settings: null,
    primed: new Set(),
    feedKey: null,
    feedDocs: [],
    feedFix: null,
    following: new Map(),
    lastFix: null,
    lastGps: 0,
    onDuty: false,
    gpsLive: false,
    stopStore: () => {},
    stopFix: () => {},
    ready,
  };
  session = s;
  s.stopStore = useStore.subscribe(onStoreChange);
  const stopFix = onFix(shareDriverPosition);
  const checkIn = window.setInterval(() => {
    if (working(useStore.getState()) && Date.now() - (s.lastFix?.at ?? 0) > GPS_QUIET_MS) checkPosition();
  }, GPS_QUIET_MS / 2);
  s.stopFix = () => {
    stopFix();
    window.clearInterval(checkIn);
  };

  listenProfile(s, resolveUser, resolveDriver);
  const mine = (field: string) => where(field, "==", uid);
  listen("requests:mine", "requests", query(collection(db(), COL.requests), mine("customerUid"), orderBy("createdAt", "desc"), limit(30)), (d) => decodeRequest(d as RequestDoc, uid) as unknown as Item);
  listen("bids:onMine", "bids", query(collection(db(), COL.bids), mine("customerUid"), orderBy("createdAt", "desc"), limit(100)), (d) => decodeBid(d as BidDoc, uid) as unknown as Item, bidEventsForCustomer);
  listen("bids:byMe", "bids", query(collection(db(), COL.bids), mine("driverUid"), orderBy("createdAt", "desc"), limit(100)), (d) => decodeBid(d as BidDoc, uid) as unknown as Item, bidEventsForDriver);
  listen("trips:mine", "trips", query(collection(db(), COL.trips), where("members", "array-contains", uid), orderBy("createdAt", "desc"), limit(50)), decodeTripDoc, tripEvents);
  listen("messages:mine", "messages", query(collection(db(), COL.messages), where("members", "array-contains", uid), orderBy("createdAt", "desc"), limit(300)), (d) => decodeMessage(d as MessageDoc) as unknown as Item, messageEvents);
  listen("reports:mine", "reports", query(collection(db(), COL.reports), mine("fromUid")), (d) => decodeReport(d as ReportDoc) as unknown as Item);
  listen("liveShares:mine", "liveShares", query(collection(db(), COL.liveShares), mine("ownerUid")), (d) => decodeLiveShare(d as LiveShareDoc) as unknown as Item);
  s.unsubs.set(
    "application",
    onSnapshot(ref(COL.applications, uid), (snap) => {
      if (session !== s) return;
      const m = new Map<string, Item>();
      if (snap.exists()) m.set(uid, decodeApplication(snap.data() as ApplicationDoc, uid) as unknown as Item);
      s.remote.applications.set("application:mine", m);
      merge("applications");
    }),
  );

  if (await isAdminUser(true)) {
    s.admin = true;
    listenAdmin(s);
  }
  // Notifications already allowed on this device: make sure the server can reach it for this account.
  void enablePush();
  return ready;
}

/** Admins also see every application, report and recent trip, and who is suspended. */
function listenAdmin(s: Session) {
  if (session !== s) return;
  startAdminData(s.uid);
  listen("applications:all", "applications", query(collection(db(), COL.applications), orderBy("submittedAt", "desc"), limit(100)), (d) => decodeApplication(d as ApplicationDoc, s.uid) as unknown as Item);
  listen("reports:all", "reports", query(collection(db(), COL.reports), orderBy("createdAt", "desc"), limit(100)), (d) => decodeReport(d as ReportDoc) as unknown as Item);
  listen("trips:all", "trips", query(collection(db(), COL.trips), orderBy("createdAt", "desc"), limit(100)), decodeTripDoc);
  s.unsubs.set(
    "suspended",
    onSnapshot(query(collection(db(), COL.users), where("suspended", "==", true)), (snap) => {
      if (session !== s) return;
      applyRemote({ suspended: snap.docs.map((d) => d.id) });
    }),
  );
}

function end() {
  const s = session;
  if (!s) return;
  session = null;
  s.unsubs.forEach((u) => u());
  stopAdminData();
  s.stopStore();
  s.stopFix();
  s.following.forEach((stop, uid) => {
    stop();
    setSpot(uid, null);
  });
  if (s.gpsLive) void rtdbRemove(rtdbRef(realtimeDb(), `${DRIVER_LOCATIONS}/${s.uid}`)).catch(() => {});
}

const formatPhone = (e164: string | null) => {
  const d = (e164 ?? "").replace(/\D/g, "");
  return d.startsWith("234") && d.length === 13 ? `+234 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : (e164 ?? "");
};

/**
 * Starts following Firebase sign-in for this tab (safe to call more than once). Signed in: sync runs and the
 * store says signed in. Signed out: sync stops and the store says signed out. Resolves once the first answer
 * is in (and the account has loaded, or four seconds have passed), so screens don't flash the wrong state.
 */
export function startCloud(): Promise<void> {
  if (firstAuth) return firstAuth;
  firstAuth = new Promise<void>((resolve) => {
    let waiting = true;
    const done = () => {
      if (waiting) {
        waiting = false;
        resolve();
      }
    };
    onUserChanged((user) => {
      if (user) {
        void Promise.race([begin(user), new Promise((r) => setTimeout(r, 4000))]).then(done, done);
        return;
      }
      end();
      if (useStore.getState().signedIn) applyRemote((st) => ({ signedIn: false, driver: { ...st.driver, online: false } }));
      done();
    });
  });
  return firstAuth;
}

/** After the code is confirmed: wait until this person's account is loaded, so we know if they're new. */
export async function loadAccount(user: User) {
  void startCloud();
  await Promise.race([begin(user), new Promise((r) => setTimeout(r, 6000))]);
}
