"use client";

import { BOT_CUSTOMERS } from "@/lib/data/people";
import { useAdminCloud } from "@/lib/firebase/admin-data";
import { CLOUD } from "@/lib/firebase/env";
import { lagosDate } from "@/lib/format";
import { driverCanReceive, useStore } from "@/lib/store";
import type { DayTicket, Person, RideRequest } from "@/lib/types";

export interface TicketRow extends DayTicket {
  driverName: string;
}
export interface TopUpRow {
  id: string;
  amount: number;
  note: string;
  at: number;
  driverName: string;
}
export interface CustomerRow extends Person {
  phone?: string;
}

const METHOD: Record<string, string> = { card: "card", transfer: "bank transfer", ussd: "USSD" };

/**
 * The platform-wide numbers for the admin pages. Cloud mode: everyone's data from Firestore.
 * Demo mode: this device's own driver and the stand-in customers.
 */
export function useAdminView(now: number) {
  const s = useStore();
  const cloud = useAdminCloud();
  const today = lagosDate(now);

  if (!CLOUD) {
    const driverName = s.driver.profile.name || "You";
    return {
      tickets: s.driver.tickets.map((t): TicketRow => ({ ...t, driverName })),
      topUps: s.driver.wallet.filter((w) => w.kind === "top_up").map((w): TopUpRow => ({ id: w.id, amount: w.amount, note: w.note, at: w.createdAt, driverName })),
      customers: [...(s.customer.profile.name ? [s.customer.profile] : []), ...BOT_CUSTOMERS] as CustomerRow[],
      requests: s.requests as RideRequest[],
      driversOnline: driverCanReceive(s, now) ? 1 : 0,
    };
  }

  const names = new Map(cloud.drivers.map((d) => [d.uid, d.name]));
  const ticketedToday = new Set(cloud.tickets.filter((t) => t.serviceDate === today).map((t) => t.driverUid));
  return {
    tickets: cloud.tickets.map((t): TicketRow => ({ ...t, driverName: names.get(t.driverUid) ?? "Driver" })),
    topUps: cloud.topUps.map((p): TopUpRow => ({ id: p.reference, amount: p.amount, note: `Top-up by ${METHOD[p.method] ?? p.method}`, at: p.paidAt ?? p.createdAt, driverName: names.get(p.uid) ?? "Driver" })),
    customers: cloud.customers as CustomerRow[],
    requests: cloud.requests,
    driversOnline: cloud.drivers.filter((d) => d.online && d.status === "approved" && ticketedToday.has(d.uid)).length,
  };
}
