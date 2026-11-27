"use client";

import { CircleCheck, LoaderCircle, MessageSquare, Phone, Siren, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useNow } from "@/hooks/use-now";
import { place } from "@/lib/data/places";
import { clock, firstName } from "@/lib/format";
import { currentFix, startWatching, type Fix } from "@/lib/location";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";
import type { Side, Trip } from "@/lib/types";

/** How long the SOS live-location link stays on. */
const SHARE_HOURS = 4;

/** 0803 000 0000 → +2348030000000, so the SMS app gets a number it can send to. */
const dialable = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("234")) return `+${d}`;
  if (d.startsWith("0") && d.length === 11) return `+234${d.slice(1)}`;
  return d;
};

// "?&body=" works on both Android and iPhone.
const smsHref = (phone: string, body: string) => `sms:${dialable(phone)}?&body=${encodeURIComponent(body)}`;

/**
 * The emergency sheet on a live trip. Call 112 is first and one tap. "Send SOS" alerts the safety team with where
 * you are and who you're with, starts a live-location link, and then helps you text it to your emergency contacts.
 */
export function SosSheet({ open, onClose, trip, by }: { open: boolean; onClose: () => void; trip: Trip; by: Side }) {
  const s = useStore();
  const now = useNow(15_000);
  const [busy, setBusy] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  // Once sent, the sheet keeps showing it for this trip, even after closing and opening it again.
  const sent = s.reports.find((r) => r.kind === "sos" && r.tripId === trip.id);
  const share = s.liveShares.find((x) => !x.stopped && x.until > now);
  const me = by === "customer" ? s.customer.profile.name : s.driver.profile.name || s.customer.profile.name;
  const from = place(trip.pickupId).name;
  const to = place(trip.dropId).name;
  const contacts = s.customer.contacts;

  const message = (shareId: string | undefined, at: Fix | null) => {
    const where = at ? ` I'm here: https://maps.google.com/?q=${at.lat.toFixed(5)},${at.lng.toFixed(5)}.` : "";
    const live = shareId ? ` Follow my live location: ${window.location.origin}/live/${shareId}` : "";
    const who =
      by === "customer"
        ? `I'm in a ${trip.driver.vehicle.description} (${trip.driver.vehicle.plate}) with ${trip.driver.short}, going from ${from} to ${to}.`
        : `I'm driving for Maza-Maza (${trip.driver.vehicle.plate}) with a customer, ${trip.customer.short}, going from ${from} to ${to}.`;
    return `SOS from ${firstName(me)}: I need help. ${who}${where}${live} If you can't reach me, call 112.`;
  };

  const sendSos = async () => {
    if (busy) return;
    setBusy(true);
    startWatching();
    let at: Fix | null = null;
    try {
      at = await currentFix(8_000);
    } catch {
      /* no location: the alert still goes, with the trip route */
    }
    setFix(at);
    const shareId = share?.id ?? s.startLiveShare(SHARE_HOURS);
    if (at) s.updateLiveShares(at);
    // UI only: this lands in the reports list. The backend will page the on-call safety team at once.
    s.report("sos", message(shareId, at), by, trip.id);
    toast(by, "SOS sent. Our safety team will call you now.");
    setBusy(false);
  };

  const text = message(share?.id, fix);

  return (
    <Sheet open={open} onClose={onClose} title="Emergency">
      <a href="tel:112" className="flex items-center gap-3 rounded-2xl bg-danger p-4 text-white">
        <span className="grid size-12 flex-none place-items-center rounded-full bg-white/20">
          <Phone size={24} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[1.2rem] leading-tight">Call 112</b>
          <small className="block text-[0.84rem] opacity-90">Police, fire and ambulance. Free from any network.</small>
        </span>
      </a>

      {!sent ? (
        <>
          <p className="text-[0.9rem]">
            Or send an SOS. We alert the Maza-Maza safety team with where you are, this trip and the {by === "customer" ? "driver's plate number" : "customer's details"}, and turn on a live-location link you can
            send to {contacts.length ? contacts.map((c) => firstName(c.name)).join(" and ") : "someone you trust"}.
          </p>
          <Button size="lg" block variant="dark" disabled={busy} onClick={() => void sendSos()}>
            {busy ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <Siren size={18} aria-hidden />}
            {busy ? "Getting your location…" : "Send SOS"}
          </Button>
        </>
      ) : (
        <>
          <div className="grid gap-1 rounded-2xl bg-accept-bg p-3.5 text-accept">
            <p className="flex items-center gap-2 font-bold">
              <CircleCheck size={18} aria-hidden /> Safety team alerted at {clock(sent.createdAt)}
            </p>
            <p className="text-[0.86rem] text-ink">
              Keep your phone with you; they&apos;ll call you.
              {share ? ` Your live location is shared until ${clock(share.until)}.` : ""}
            </p>
          </div>
          <p className="font-bold">Tell someone you trust</p>
          <div className="grid gap-2">
            {contacts.map((c) => (
              <a key={c.id} href={smsHref(c.phone, text)} className="flex min-h-12 items-center gap-3 rounded-xl border-[1.5px] border-line px-3.5 font-bold hover:border-ink">
                <MessageSquare size={18} aria-hidden /> Text {firstName(c.name)}
                <span className="tabular ml-auto text-[0.8rem] font-semibold text-muted">{c.phone}</span>
              </a>
            ))}
            <a
              href={`https://wa.me/?text=${encodeURIComponent(text)}`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center gap-3 rounded-xl border-[1.5px] border-line px-3.5 font-bold hover:border-ink"
            >
              <MessageSquare size={18} aria-hidden /> Send on WhatsApp
            </a>
            {!contacts.length && (
              <Link href="/account/safety" onClick={onClose} className="flex items-center gap-2 text-[0.88rem] font-semibold text-brand">
                <UserPlus size={16} aria-hidden /> Add emergency contacts for next time
              </Link>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
