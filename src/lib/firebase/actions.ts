"use client";

// Calls to the app's API for the things the browser isn't trusted to do itself: matching a bid,
// starting and checking wallet top-ups, and buying a day ticket. Each sends the Firebase ID token.

import type { DayTicket, TopUpMethod } from "../types";
import { idToken } from "./auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function api<T>(path: string, body: unknown = {}): Promise<T> {
  const token = await idToken();
  if (!token) throw new ApiError(401, "Sign in first.");
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong. Try again.");
  return data;
}

export const acceptBidOnServer = (bidId: string, tripId: string) => api<{ tripId: string }>("/api/trips/accept", { bidId, tripId });

export interface TopUpStart {
  reference: string;
  amount: number;
  provider: "paystack" | "simulator";
  checkoutUrl?: string;
  transfer?: { accountNumber: string; accountName: string | null; bankName: string | null; expiresAt: string };
}

export const startTopUp = (amount: number, method: TopUpMethod) => api<TopUpStart>("/api/wallet/topup", { amount, method });

export type PaymentState = { reference: string; status: "PENDING" | "PAID" | "FAILED" | "REVERSED" | "REVIEW"; amount: number };

export const verifyTopUp = (reference: string) => api<PaymentState>("/api/wallet/verify", { reference });

export const simulatePaid = (reference: string) => api<PaymentState>("/api/wallet/sim-pay", { reference });

export const buyTicketOnServer = () => api<{ ticket: DayTicket }>("/api/wallet/ticket");
