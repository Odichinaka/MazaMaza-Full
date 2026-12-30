// How the app's records are stored in Firestore (see docs/data-model.md). Shared by the browser and the server.
//
// The screens think in "me" and "other" (the signed-in person versus everyone else). Firestore stores real user
// ids instead, so a record reads as "me" on one phone and as someone else on the other.

import { geohashForLocation } from "geofire-common";
import { place, registerPlace } from "../data/places";
import type {
  Bid,
  ChatMessage,
  DayTicket,
  DriverApplication,
  DriverPublic,
  DriverStatus,
  EmergencyContact,
  LiveShare,
  Place,
  Report,
  RideRequest,
  Role,
  SavedPlace,
  Source,
  Trip,
  WalletEntry,
} from "../types";

export const COL = {
  users: "users",
  drivers: "drivers",
  applications: "applications",
  requests: "requests",
  bids: "bids",
  trips: "trips",
  messages: "messages",
  reports: "reports",
  liveShares: "liveShares",
  payments: "payments",
  config: "config",
  driverFiles: "driverFiles",
} as const;

export const SETTINGS_DOC = "settings";
export const DRIVER_LOCATIONS = "driverLocations";

export interface RequestDoc extends Omit<RideRequest, "source"> {
  customerUid: string;
  /** Copies of the places, since a GPS pickup only exists on the customer's phone. */
  pickupPlace: Place;
  dropPlace: Place;
  /** Pickup geohash, for finding requests near a driver. */
  geohash: string;
}

export interface BidDoc extends Omit<Bid, "source"> {
  driverUid: string;
  customerUid: string;
}

export interface TripDoc extends Omit<Trip, "customerSource" | "driverSource"> {
  customerUid: string;
  driverUid: string;
  /** Both people on the trip, for security rules and "my trips" queries. */
  members: string[];
  pickupPlace: Place;
  dropPlace: Place;
}

export interface MessageDoc extends ChatMessage {
  senderUid: string;
  members: string[];
}

export interface ReportDoc extends Report {
  fromUid: string;
}

export interface LiveShareDoc extends LiveShare {
  ownerUid: string;
}

export interface ApplicationDoc extends Omit<DriverApplication, "isMe"> {
  uid: string;
}

/** A driver's document, with its bytes in a `parts` subcollection. Server only (lib/server/documents.ts). */
export interface FileDoc {
  uid: string;
  key: string;
  type: "image/jpeg" | "application/pdf";
  size: number;
  parts: number;
  uploadedAt: number;
}

export interface UserDoc {
  name: string;
  short: string;
  email: string;
  phone: string;
  /** What they registered as. */
  role?: Role;
  faceCheckedAt?: number;
  contacts: EmergencyContact[];
  savedPlaces: SavedPlace[];
  lastOffers: Record<string, number>;
  /** Set by admins. A suspended customer can't book. */
  suspended?: boolean;
  createdAt: number;
}

export interface DriverDoc extends DriverPublic {
  status: DriverStatus;
  online: boolean;
  /** Wallet balance in naira. Only the server changes it. */
  balance?: number;
  updatedAt: number;
}

export interface PaymentDoc {
  reference: string;
  uid: string;
  amount: number;
  method: "card" | "transfer" | "ussd";
  provider: "paystack";
  status: "PENDING" | "PAID" | "FAILED" | "REVERSED" | "REVIEW";
  createdAt: number;
  updatedAt: number;
  paidAt?: number;
  amountPaid?: number;
  channel?: string | null;
  providerRef?: string | null;
  note?: string;
}

export type WalletEntryDoc = WalletEntry & { reference?: string };
export type TicketDoc = DayTicket;

const src = (uid: string, me: string): Source => (uid === me ? "me" : "other");

/** Removes keys whose value is undefined; Firestore won't store them. */
export function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const remember = (...ps: (Place | undefined)[]) => ps.forEach((p) => p && registerPlace(p));

/** A copy without the given keys. */
export function omit<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  const out = { ...o };
  for (const k of keys) delete out[k];
  return out;
}

export function encodeRequest(r: RideRequest, me: string): RequestDoc {
  const pickup = place(r.pickupId);
  return clean({
    ...omit(r, "source"),
    customer: { ...r.customer, id: me },
    customerUid: me,
    pickupPlace: pickup,
    dropPlace: place(r.dropId),
    geohash: geohashForLocation([pickup.lat, pickup.lng]),
  });
}

export function decodeRequest(d: RequestDoc, me: string): RideRequest {
  remember(d.pickupPlace, d.dropPlace);
  return { ...omit(d, "customerUid", "pickupPlace", "dropPlace", "geohash"), source: src(d.customerUid, me) };
}

export function encodeBid(b: Bid, me: string, customerUid: string): BidDoc {
  return clean({ ...omit(b, "source"), driver: { ...b.driver, id: me }, driverUid: me, customerUid });
}

export function decodeBid(d: BidDoc, me: string): Bid {
  return { ...omit(d, "driverUid", "customerUid"), source: src(d.driverUid, me) };
}

export function decodeTrip(d: TripDoc, me: string): Trip {
  remember(d.pickupPlace, d.dropPlace);
  return { ...omit(d, "customerUid", "driverUid", "members", "pickupPlace", "dropPlace"), customerSource: src(d.customerUid, me), driverSource: src(d.driverUid, me) };
}

export function decodeMessage(d: MessageDoc): ChatMessage {
  return omit(d, "senderUid", "members");
}

export function decodeApplication(d: ApplicationDoc, me: string): DriverApplication {
  return { ...omit(d, "uid"), id: d.uid, isMe: d.uid === me || undefined };
}

export function decodeReport(d: ReportDoc): Report {
  return d;
}

export function decodeLiveShare(d: LiveShareDoc): LiveShare {
  return omit(d, "ownerUid");
}

/** Fields that never change after a record is created, or that only exist on one side. */
export const FIXED_FIELDS = new Set(["id", "source", "customerSource", "driverSource", "isMe"]);

/** The top-level fields that differ between two versions of a record, with undefined meaning "removed". */
export function changedFields<T extends object>(prev: T, next: T): Partial<Record<keyof T, unknown>> {
  const out: Partial<Record<keyof T, unknown>> = {};
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<keyof T & string>;
  for (const k of keys) {
    if (FIXED_FIELDS.has(k)) continue;
    if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) out[k] = next[k];
  }
  return out;
}
