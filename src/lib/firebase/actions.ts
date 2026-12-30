"use client";

// Calls to the app's API for the things the browser isn't trusted to do itself: matching a bid,
// starting and checking wallet top-ups, and buying a day ticket. Each sends the Firebase ID token.

import type { DayTicket, Payout, TopUpMethod } from "../types";
import { idToken } from "./auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function api<T>(path: string, body: unknown = {}, method: "POST" | "GET" = "POST"): Promise<T> {
  const token = await idToken();
  if (!token) throw new ApiError(401, "Sign in first.");
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: method === "GET" ? undefined : JSON.stringify(body),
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
  checkoutUrl?: string;
  transfer?: { accountNumber: string; accountName: string | null; bankName: string | null; expiresAt: string };
}

export const startTopUp = (amount: number, method: TopUpMethod) => api<TopUpStart>("/api/wallet/topup", { amount, method });

export type PaymentState = { reference: string; status: "PENDING" | "PAID" | "FAILED" | "REVERSED" | "REVIEW"; amount: number };

export const verifyTopUp = (reference: string) => api<PaymentState>("/api/wallet/verify", { reference });

export const buyTicketOnServer = () => api<{ ticket: DayTicket }>("/api/wallet/ticket");

/** The banks a driver can be paid into. */
export const listBanks = () => api<{ banks: { name: string; code: string }[] }>("/api/driver/payout", undefined, "GET");

/** Asks the bank whose account it is. With `save`, it becomes the account passengers see. */
export const checkPayout = (bankCode: string, accountNumber: string, save = false) => api<{ payout: Payout }>("/api/driver/payout", { bankCode, accountNumber, save });
