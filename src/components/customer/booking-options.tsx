"use client";

import { Bus, CalendarClock, Car, CarFront, CarTaxiFront, ChevronRight, Plane, Zap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/controls";
import { Sheet } from "@/components/ui/sheet";
import { MIN_LEAD_MIN, fromInputValue } from "@/lib/airport";
import { clock, dayLabel, lagosDate, naira } from "@/lib/format";
import { estimateTrip, fareSettings, quoteFare, touchesAirport, type RouteSize } from "@/lib/pricing";
import { RIDE_CLASS_ORDER, RIDE_CLASSES } from "@/lib/ride-classes";
import { place } from "@/lib/data/places";
import { upcomingTrips, useStore } from "@/lib/store";
import type { FlightInfo, Place, RideClass } from "@/lib/types";

const CLASS_ICON = { economy: Car, comfort: CarFront, suv: CarTaxiFront, group: Bus } as const;
const MIN = 60_000;

/** Economy, Comfort, SUV and Group, each with its recommended fare for this trip. */
export function ClassPicker({ route, a, b, at, value, onChange }: { route: RouteSize; a: Place; b: Place; at: number; value: RideClass; onChange: (c: RideClass) => void }) {
  const settings = useStore((s) => s.settings);
  const fare = fareSettings(settings);
  const trip = estimateTrip(route, "ride", at);
  const airport = touchesAirport(a, b);
  return (
    <div className="grid gap-2">
      <p className="text-[0.85rem] font-bold">Vehicle</p>
      <div role="radiogroup" aria-label="Vehicle" className="grid grid-cols-2 gap-2">
        {RIDE_CLASS_ORDER.map((c) => {
          const on = c === value;
          const Icon = CLASS_ICON[c];
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(c)}
              className={`grid gap-0.5 rounded-2xl border-2 bg-surface p-3 text-left transition-colors ${on ? "border-ink" : "border-line hover:border-muted"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <Icon size={20} aria-hidden />
                <b className="tabular font-display text-[0.9rem] tracking-tight">{naira(quoteFare(trip, "ride", fare, airport, c).recommended)}</b>
              </span>
              <b className="text-[0.95rem]">{RIDE_CLASSES[c].label}</b>
              <small className="text-[0.72rem] text-muted">{RIDE_CLASSES[c].seats}</small>
            </button>
          );
        })}
      </div>
      <p className="text-[0.74rem] text-muted">{RIDE_CLASSES[value].blurb}.</p>
    </div>
  );
}

const STEP = 15 * MIN;
const DAY = 24 * 60 * MIN;
const roundUp = (t: number, step: number) => Math.ceil(t / step) * step;

/** When the pickup is, in words: one row that says it, and a sheet to change it. */
export function WhenPicker({ value, onChange, now, hint }: { value: number | null; onChange: (t: number | null) => void; now: number; hint: string }) {
  const [open, setOpen] = useState(false);
  const Icon = value === null ? Zap : CalendarClock;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-[56px] items-center gap-3 rounded-[18px] border-[1.5px] border-line bg-surface py-2 pr-2.5 pl-3 text-left hover:border-ink">
        <span className={`grid size-9 flex-none place-items-center rounded-full ${value === null ? "bg-surface-2" : "bg-danfo text-on-danfo"}`}>
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-[0.95rem] leading-tight">{value === null ? "Pick up now" : `${dayName(value, now)}, ${clock(value)}`}</b>
          <small className="block text-[0.76rem] leading-snug text-muted">{value === null ? hint : "Drivers can accept now. We'll remind you both."}</small>
        </span>
        <span className="flex-none rounded-full bg-surface-2 px-3 py-1.5 text-[0.8rem] font-bold">{value === null ? "Schedule" : "Change"}</span>
      </button>
      {open && (
        <WhenSheet
          value={value}
          now={now}
          onClose={() => setOpen(false)}
          onPick={(t) => {
            onChange(t);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

const dayName = (t: number, now: number) => (lagosDate(t) === lagosDate(now) ? "Today" : lagosDate(t) === lagosDate(now + DAY) ? "Tomorrow" : dayLabel(t));

/** Pick a day, then a time, up to a week ahead. */
function WhenSheet({ value, now: opened, onClose, onPick }: { value: number | null; now: number; onClose: () => void; onPick: (t: number | null) => void }) {
  // Times shouldn't shift while someone's choosing, so the clock stops when the sheet opens.
  const [now] = useState(opened);
  const min = roundUp(now + MIN_LEAD_MIN * MIN, STEP);
  const max = now + 7 * DAY;
  const [at, setAt] = useState(() => Math.min(max, Math.max(min, value ?? roundUp(now + 60 * MIN, STEP))));
  const dayStart = (t: number) => fromInputValue(`${lagosDate(t)}T00:00`);
  const days = Array.from({ length: 8 }, (_, i) => dayStart(now) + i * DAY).filter((d) => d + DAY > min && d < max);
  const start = dayStart(at);
  const times = Array.from({ length: DAY / STEP }, (_, i) => start + i * STEP).filter((t) => t >= min && t <= max);
  // A time worked out from a flight may sit between the quarter hours.
  if (!times.includes(at)) times.push(at);
  times.sort((x, y) => x - y);
  const chooseDay = (d: number) => setAt(Math.min(max, Math.max(min, d + (at - start))));

  return (
    <Sheet open onClose={onClose} title="When should we pick you up?">
      <div role="group" aria-label="Day" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {days.map((d) => (
          <Chip key={d} on={d === start} onClick={() => chooseDay(d)} className="min-h-11 flex-none px-4">
            {dayName(d, now)}
          </Chip>
        ))}
      </div>
      <label className="grid gap-1.5 text-[0.85rem] font-bold">
        Time
        <select value={at} onChange={(e) => setAt(Number(e.target.value))} className="tabular min-h-[56px] rounded-2xl border-[1.5px] border-line bg-surface px-4 font-display text-[1.3rem] font-bold outline-none focus:border-brand">
          {times.map((t) => (
            <option key={t} value={t}>
              {clock(t)}
            </option>
          ))}
        </select>
      </label>
      <Button size="lg" block onClick={() => onPick(at)}>
        Pick up {dayName(at, now) === "Today" || dayName(at, now) === "Tomorrow" ? dayName(at, now).toLowerCase() : dayName(at, now)} at {clock(at)}
      </Button>
      {value !== null && (
        <Button variant="ghost" size="lg" block onClick={() => onPick(null)}>
          Pick up now instead
        </Button>
      )}
    </Sheet>
  );
}

/** The flight an airport booking is built around, with a way back to change it. */
export function FlightSummary({ flight, pickupAt }: { flight: FlightInfo; pickupAt: number | null }) {
  const depart = flight.kind === "departure";
  return (
    <Link href="/ride/airport" className="flex items-center gap-3 rounded-2xl bg-danfo-soft px-3.5 py-3 text-[0.86rem]">
      <Plane size={20} className="flex-none" aria-hidden />
      <span className="min-w-0 flex-1">
        <b className="block">
          {flight.number ? `Flight ${flight.number}` : "Your flight"} {depart ? "departs" : "lands"} {dayLabel(flight.time)}, {clock(flight.time)}
          {flight.international ? " · international" : ""}
        </b>
        <small className="text-muted">{pickupAt ? `Pickup ${clock(pickupAt)}, worked out from your flight` : "Pickup now"} · Change</small>
      </span>
      <ChevronRight size={18} className="flex-none text-muted" aria-hidden />
    </Link>
  );
}

/** Rides booked for later, on the home and Activity screens. */
export function UpcomingTrips() {
  const s = useStore();
  const trips = upcomingTrips(s, "customer");
  if (!trips.length) return null;
  return (
    <section className="grid gap-2">
      <p className="kicker">Upcoming</p>
      <ul className="grid gap-2">
        {trips.map((t) => (
          <li key={t.id}>
            <Link href={`/ride/trip/${t.id}`} className="flex items-center gap-3 rounded-2xl border-[1.5px] border-line bg-surface px-3.5 py-3 hover:border-ink">
              <span className="grid size-10 flex-none place-items-center rounded-xl bg-danfo text-on-danfo">
                {t.flight ? <Plane size={20} aria-hidden /> : <CalendarClock size={20} aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[0.92rem]">
                  {dayLabel(t.scheduledFor ?? t.createdAt)}, {clock(t.scheduledFor ?? t.createdAt)} · {place(t.dropId).name}
                </b>
                <small className="block text-[0.76rem] text-muted">
                  {t.driver.short} · {t.driver.vehicle.plate} · {naira(t.price)}
                </small>
              </span>
              <ChevronRight size={18} className="text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
