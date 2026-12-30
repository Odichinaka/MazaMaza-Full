"use client";

import { useAdminCloud } from "@/lib/firebase/admin-data";
import { lagosDate } from "@/lib/format";
import type { DayTicket, Person, Role } from "@/lib/types";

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
  role?: Role;
}

const METHOD: Record<string, string> = { card: "card", transfer: "bank transfer", ussd: "USSD" };

/** The platform-wide numbers for the admin pages, from everyone's records in Firestore. */
export function useAdminView(now: number) {
  const cloud = useAdminCloud();
  const today = lagosDate(now);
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
