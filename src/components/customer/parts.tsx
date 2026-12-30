"use client";

import { Car, Package } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Avatar, Pill, Stars } from "@/components/ui/display";
import { capitalise, clock, firstName, naira } from "@/lib/format";
import { place } from "@/lib/data/places";
import { fareSettings, nextJobPrice } from "@/lib/pricing";
import { quoteFor } from "@/lib/quotes";
import { activeCustomerTrip, openCustomerRequest, placeName, useStore } from "@/lib/store";
import type { Bid, Mode } from "@/lib/types";

function changeMode(m: Mode) {
  const { customer, settings, setDraft } = useStore.getState();
  const { pickupId, dropId, offer, mode } = customer.draft;
  if (m === mode) return;
  // If the offer is still the recommended fare, follow it to the new service (bikes cost less than cars).
  let next = offer;
  if (dropId) {
    const at = Date.now();
    const quote = (x: Mode) => quoteFor(place(pickupId), place(dropId), x, at, settings).recommended;
    if (offer === quote(mode)) next = quote(m);
  }
  setDraft({ mode: m, notes: [], offer: next });
}

const SERVICES = [
  { mode: "ride", icon: Car, label: "Ride", sub: "Go by car" },
  { mode: "send", icon: Package, label: "Send", sub: "Parcel by bike" },
] as const;

/** The main choice on the booking screens, so it stands out from the settings under it. */
export function ModeSwitch() {
  const mode = useStore((s) => s.customer.draft.mode);
  return (
    <div role="group" aria-label="Service" className="relative grid grid-cols-2 rounded-[18px] bg-surface-2 p-1">
      <span aria-hidden className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-[14px] bg-brand transition-transform duration-200 ease-out motion-reduce:transition-none ${mode === "send" ? "translate-x-full" : ""}`} />
      {SERVICES.map(({ mode: m, icon: Icon, label, sub }) => {
        const on = m === mode;
        return (
          <button key={m} type="button" aria-pressed={on} onClick={() => changeMode(m)} className={`relative flex min-h-[56px] items-center gap-2.5 rounded-[14px] px-3.5 text-left transition-colors ${on ? "text-on-brand" : "text-ink"}`}>
            <Icon size={24} className={`flex-none ${on ? "text-danfo dark:text-on-brand" : ""}`} aria-hidden />
            <span className="min-w-0">
              <b className="block text-[1rem] leading-tight">{label}</b>
              <small className={`block truncate text-[0.74rem] leading-tight ${on ? "opacity-75" : "text-muted"}`}>{sub}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function BidCard({ bid, onAccept, onDecline, scheduledFor }: { bid: Bid; onAccept: () => void; onDecline: () => void; scheduledFor?: number }) {
  const settings = useStore((s) => s.settings);
  const fare = fareSettings(settings);
  // A rider finishing a delivery nearby takes this as their next job, so it costs less.
  const price = bid.nextJob ? nextJobPrice(bid.amount, fare) : bid.amount;
  return (
    <li className={`grid animate-enter grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 rounded-2xl border-[1.5px] bg-surface p-3 border-line`}>
      <Avatar name={bid.driver.name} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.9rem] font-bold">
          {bid.driver.short} <Stars of={bid.driver} />
        </p>
        <p className="text-[0.76rem] leading-snug text-muted">
          {capitalise(bid.driver.vehicle.description)} · {bid.driver.vehicle.plate}
        </p>
        <p className="text-[0.76rem] text-muted">
          {scheduledFor
            ? `Will pick you up at ${clock(scheduledFor)}`
            : bid.nextJob
              ? `Finishing a delivery nearby · with you in about ${bid.etaMin} min`
              : `${bid.etaMin} min away`}
        </p>
      </div>
      <div className="grid justify-items-end gap-1">
        <Pill tone={bid.kind === "accept" ? "accept" : "counter"}>{bid.kind === "accept" ? "Accepts" : "Counter"}</Pill>
        <b className="tabular font-mono text-[0.94rem] font-semibold">{naira(price)}</b>
        {bid.nextJob && <s className="tabular font-mono text-[0.72rem] text-muted">{naira(bid.amount)}</s>}
      </div>
      {bid.nextJob && (
        <p className="col-span-2 col-start-2 rounded-lg bg-danfo-soft px-2.5 py-1.5 text-[0.76rem]">
          <b>Next job, {fare.nextJobPct}% off.</b> Wait a few extra minutes and pay {naira(price)}.
        </p>
      )}
      <div className="col-span-2 col-start-2 mt-1 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDecline}>
          Decline
        </Button>
        <Button size="sm" onClick={onAccept}>
          Accept {naira(price)}
        </Button>
      </div>
    </li>
  );
}

/** Shown on the home screen when a request or trip is still going. */
export function ResumeBanner() {
  const s = useStore();
  const trip = activeCustomerTrip(s);
  const req = openCustomerRequest(s);
  if (trip) {
    const name = firstName(trip.driver.name);
    const label =
      trip.stage === "payment" && !trip.customerPaid
        ? `Pay ${name} ${naira(trip.price)}`
        : trip.stage === "payment" || trip.stage === "completed"
          ? `Rate your trip with ${name}`
          : `${name} is on your trip to ${placeName(trip.dropId)}`;
    return (
      <Link href={`/ride/trip/${trip.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-bg">
        <span className="text-[0.9rem] font-semibold">{label}</span>
        <span className="text-[0.84rem] font-bold text-danfo">Open</span>
      </Link>
    );
  }
  if (req) {
    const n = s.bids.filter((b) => b.requestId === req.id && b.status === "active").length;
    return (
      <Link href={`/ride/request/${req.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-bg">
        <span className="text-[0.9rem] font-semibold">
          Your {naira(req.offer)} offer is open · {n} {n === 1 ? "reply" : "replies"}
        </span>
        <span className="text-[0.84rem] font-bold text-danfo">Open</span>
      </Link>
    );
  }
  return null;
}
