"use client";

// What admins see across the whole platform in cloud mode: every customer, driver, day ticket, wallet top-up and
// recent request. Kept apart from the main store so an admin who also rides or drives doesn't see other people's
// requests in their own screens. Started and stopped by lib/firebase/sync.ts.

import { collection, collectionGroup, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from "firebase/firestore";
import { create } from "zustand";
import type { DayTicket, Person, RideRequest } from "../types";
import { firestore } from "./client";
import { COL, decodeRequest, type DriverDoc, type PaymentDoc, type RequestDoc, type UserDoc } from "./model";

export interface AdminCustomer extends Person {
  phone: string;
  createdAt: number;
}
export interface AdminDriver extends DriverDoc {
  uid: string;
}
export interface AdminTicket extends DayTicket {
  driverUid: string;
}

interface AdminCloud {
  customers: AdminCustomer[];
  drivers: AdminDriver[];
  tickets: AdminTicket[];
  topUps: PaymentDoc[];
  requests: RideRequest[];
}

const EMPTY: AdminCloud = { customers: [], drivers: [], tickets: [], topUps: [], requests: [] };
export const useAdminCloud = create<AdminCloud>(() => EMPTY);

let unsubs: Unsubscribe[] = [];

export function startAdminData(me: string) {
  stopAdminData();
  const db = firestore();
  const set = useAdminCloud.setState;
  const failed = (what: string) => (err: { code?: string }) => console.warn(`Admin ${what} stopped:`, err.code);
  unsubs = [
    onSnapshot(
      query(collection(db, COL.users), orderBy("createdAt", "desc"), limit(300)),
      (snap) =>
        set({
          customers: snap.docs.map((d) => {
            const u = d.data() as UserDoc;
            return { id: d.id, name: u.name || "No name yet", short: u.short || u.name || "New customer", rating: u.rating ?? 5, phone: u.phone ?? "", createdAt: u.createdAt ?? 0 };
          }),
        }),
      failed("customers"),
    ),
    onSnapshot(query(collection(db, COL.drivers), limit(300)), (snap) => set({ drivers: snap.docs.map((d) => ({ ...(d.data() as DriverDoc), uid: d.id })) }), failed("drivers")),
    onSnapshot(
      query(collectionGroup(db, "tickets"), orderBy("boughtAt", "desc"), limit(300)),
      (snap) => set({ tickets: snap.docs.map((d) => ({ ...(d.data() as DayTicket), driverUid: d.ref.parent.parent?.id ?? "" })) }),
      failed("tickets"),
    ),
    onSnapshot(
      query(collection(db, COL.payments), where("status", "==", "PAID"), orderBy("createdAt", "desc"), limit(50)),
      (snap) => set({ topUps: snap.docs.map((d) => d.data() as PaymentDoc) }),
      failed("top-ups"),
    ),
    onSnapshot(
      query(collection(db, COL.requests), orderBy("createdAt", "desc"), limit(100)),
      (snap) => set({ requests: snap.docs.map((d) => decodeRequest(d.data() as RequestDoc, me)) }),
      failed("requests"),
    ),
  ];
}

export function stopAdminData() {
  unsubs.forEach((u) => u());
  unsubs = [];
  useAdminCloud.setState(EMPTY);
}
