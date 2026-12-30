"use client";

import { Bike, Car } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetPick, useRole } from "@/components/auth/onboarding";
import { docsFor, FileRow, SelfieRow } from "@/components/driver/documents";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/controls";
import { Logo } from "@/components/ui/display";
import { Toaster } from "@/components/ui/toaster";
import { CITY, LOCALS } from "@/lib/city";
import type { DocKey, SentFile } from "@/lib/documents";
import { naira } from "@/lib/format";
import { useStore } from "@/lib/store";
import { RIDE_CLASS_ORDER, RIDE_CLASSES } from "@/lib/ride-classes";
import type { RideClass, Role, VehicleType } from "@/lib/types";

const STEPS = ["Vehicle", "About you", "Your vehicle", "Documents", "Guarantor", "Review"];
/** The two ways to work. Someone who signed up as a driver or a rider sees only theirs. */
const WORK = {
  car: { icon: Car, label: "Car driver", sub: "Rides in Economy, Comfort, SUV or Group", title: "Drive with Maza-Maza", intro: "You carry passengers in your car. You buy a day ticket only on the days you go out, and keep every fare.", other: "I'll deliver by motorbike instead" },
  bike: { icon: Bike, label: "Dispatch rider", sub: "Parcels, food and documents. No passengers.", title: "Deliver with Maza-Maza", intro: "You deliver parcels on your motorbike. You buy a day ticket only on the days you go out, and keep every fare.", other: "I'll drive a car instead" },
} as const;

const phoneOk = (p: string) => p.replace(/\D/g, "").length >= 10;

export default function DriverSignup() {
  const router = useRouter();
  const submit = useStore((s) => s.submitApplication);
  const setRole = useStore((s) => s.setRole);
  const settings = useStore((s) => s.settings);
  const status = useStore((s) => s.driver.status);
  const accountName = useStore((s) => s.customer.profile.name);
  const accountPhone = useStore((s) => s.customer.phone);
  const TICKET_PRICE = { car: settings.ticketCar, bike: settings.ticketBike };
  const [step, setStep] = useState(0);
  const savedRole = useStore((s) => s.customer.role);
  const lastVehicle = useStore((s) => s.driver.profile.vehicle.type);
  const role = useRole();
  // Drivers start on the car and riders on the motorbike. A change made here lasts until they pick another role.
  const [changed, setChanged] = useState<{ role: Role | null; type: VehicleType } | null>(null);
  const type: VehicleType = changed?.role === role && changed ? changed.type : role === "rider" ? "bike" : role === "driver" ? "car" : lastVehicle;
  const setType = (t: VehicleType) => setChanged({ role, type: t });
  const oneKind = role === "driver" || role === "rider";
  const work = WORK[type];
  const DOCS = docsFor(type);
  const [rideClass, setRideClass] = useState<RideClass>("economy");
  const [f, setF] = useState({ city: CITY.name as string, name: accountName, phone: accountPhone, nin: "", licence: "", vehicle: "", plate: "", gName: "", gPhone: "", gRel: "" });
  const [picked, setFiles] = useState<Partial<Record<DocKey, SentFile>>>({});
  // Sending it again after we asked for a change: what we already have for this vehicle doesn't need sending twice.
  const before = useStore((s) => s.applications.find((a) => a.isMe));
  const onFile = Object.fromEntries((before?.vehicleType === type ? before.documents : []).flatMap((d) => (d.uploadedAt ? [[d.key, { name: d.fileName ?? "On file", at: d.uploadedAt }]] : [])));
  // The selfie is the live check, not a file. Someone who did it while signing up doesn't do it twice.
  const selfieAt = useStore((s) => s.customer.faceCheckedAt);
  const files: Partial<Record<DocKey, SentFile>> = { ...onFile, ...picked, selfie: selfieAt ? { name: "Live selfie check passed", at: selfieAt } : undefined };
  const [agree, setAgree] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const valid = [
    true,
    f.name.trim().split(" ").length >= 2 && phoneOk(f.phone) && /^\d{11}$/.test(f.nin) && f.licence.trim().length >= 6,
    f.vehicle.trim().length >= 4 && f.plate.trim().length >= 6,
    DOCS.every((d) => files[d.key]),
    f.gName.trim().length >= 3 && phoneOk(f.gPhone) && f.gRel.trim().length >= 2,
    agree,
  ][step];

  useEffect(() => {
    if (status === "pending" || status === "approved") router.replace("/driver");
  }, [status, router]);

  const finish = () => {
    submit({
      name: f.name.trim(),
      phone: f.phone.trim(),
      city: f.city,
      vehicleType: type,
      rideClass: type === "car" ? rideClass : undefined,
      vehicle: f.vehicle.trim(),
      plate: f.plate.trim().toUpperCase(),
      nin: f.nin,
      licence: f.licence.trim().toUpperCase(),
      guarantor: { name: f.gName.trim(), phone: f.gPhone.trim(), relationship: f.gRel.trim() },
      files,
    });
    // Someone who registered as a passenger stays one, and works as well.
    if (savedRole !== "passenger") setRole(type === "bike" ? "rider" : "driver");
    forgetPick();
    router.push("/driver");
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="on-hero bg-hero pt-[env(safe-area-inset-top)] text-on-hero">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="Maza-Maza home">
            <Logo />
          </Link>
          <span className="text-right text-[0.84rem] leading-snug text-on-hero-muted">
            {oneKind && <b className="block text-on-hero">{type === "bike" ? "Rider application" : "Driver application"}</b>}
            Step {step + 1} of {STEPS.length}
          </span>
        </div>
        <ol className="mx-auto grid max-w-xl grid-cols-6 gap-1 px-4 pb-3" aria-label="Sign-up steps">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={`h-1.5 rounded-full ${i <= step ? "bg-danfo" : "bg-hero-2"}`}>
              <span className="sr-only">{label}</span>
            </li>
          ))}
        </ol>
      </header>

      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-4 px-4 py-5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="font-display text-[1.3rem] font-bold tracking-tight">{[oneKind ? work.title : "How will you work?", "About you", "Your vehicle", "Upload documents", "Your guarantor", "Check and send"][step]}</h1>
        </div>

        {step === 0 && (
          <>
            <p className="text-muted">{oneKind ? work.intro : "Choose how you'll work. You buy a day ticket only on the days you go out, and keep every fare."}</p>
            {oneKind && (
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border-2 border-brand bg-brand-soft p-4">
                <work.icon size={28} aria-hidden />
                <span>
                  <b className="block">{work.label}</b>
                  <span className="text-[0.84rem] text-muted">{work.sub}</span>
                </span>
                <span className="text-right font-display text-[1.2rem] font-bold">
                  {naira(TICKET_PRICE[type])} <small className="block font-sans text-[0.8rem] font-semibold text-muted">a day you work</small>
                </span>
              </div>
            )}
            {!oneKind && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(["car", "bike"] as const).map((v) => {
                const { icon: Icon, label, sub } = WORK[v];
                return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={type === v}
                  onClick={() => setType(v)}
                  className={`grid gap-2 rounded-2xl border-2 p-4 text-left ${type === v ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-ink"}`}
                >
                  <Icon size={28} aria-hidden />
                  <b>{label}</b>
                  <span className="text-[0.84rem] text-muted">{sub}</span>
                  <span className="font-display text-[1.2rem] font-bold">
                    {naira(TICKET_PRICE[v])} <small className="font-sans text-[0.8rem] font-semibold text-muted">/ day you work</small>
                  </span>
                </button>
                );
              })}
            </div>
            )}
            {type === "car" && (
              <div className="grid gap-2">
                <p className="text-[0.85rem] font-bold">Your car&apos;s class</p>
                <div role="radiogroup" aria-label="Car class" className="grid grid-cols-2 gap-2">
                  {RIDE_CLASS_ORDER.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={rideClass === c}
                      onClick={() => setRideClass(c)}
                      className={`grid gap-0.5 rounded-xl border-2 p-3 text-left ${rideClass === c ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-ink"}`}
                    >
                      <b>{RIDE_CLASSES[c].label}</b>
                      <small className="text-[0.76rem] text-muted">
                        {RIDE_CLASSES[c].seats}. {RIDE_CLASSES[c].blurb}.
                      </small>
                    </button>
                  ))}
                </div>
                <p className="text-[0.78rem] text-muted">You&apos;ll get requests from customers who choose this class. We check it against your vehicle papers.</p>
              </div>
            )}
            <div className="grid gap-1.5">
              <label htmlFor="city" className="text-[0.85rem] font-bold">
                Where you&apos;ll mostly work
              </label>
              <select id="city" className="min-h-11 rounded-xl border-[1.5px] border-line bg-surface px-3 font-semibold" value={f.city} onChange={set("city")}>
                {LOCALS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <p className="text-[0.78rem] text-muted">Your local government in {CITY.state}. You can take trips anywhere in the state.</p>
            </div>
            <p className="text-[0.84rem] text-muted">
              You&apos;ll need: your NIN, driver&apos;s licence, {type === "bike" ? "motorbike" : "car"} papers, a selfie, a photo of your {type === "bike" ? "motorbike" : "car"} and a guarantor.
            </p>
            {oneKind && (
              <button type="button" onClick={() => setType(type === "bike" ? "car" : "bike")} className="justify-self-start text-[0.9rem] font-bold text-brand">
                {work.other}
              </button>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <Field id="name" label="Full name" value={f.name} onChange={set("name")} placeholder="As it appears on your ID" autoComplete="name" />
            <Field id="phone" label="Phone number" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="0803 000 0000" hint="We send trip offers and your login code here." />
            <Field id="nin" label="NIN" inputMode="numeric" value={f.nin} onChange={(e) => setF({ ...f, nin: e.target.value.replace(/\D/g, "").slice(0, 11) })} placeholder="11 digits" error={f.nin && f.nin.length !== 11 ? "Your NIN has 11 digits." : undefined} />
            <Field id="licence" label="Driver's licence number" value={f.licence} onChange={set("licence")} placeholder="e.g. LAG12345AA01" />
          </>
        )}

        {step === 2 && (
          <>
            <Field id="vehicle" label={type === "car" ? "Car (colour, make, model, year)" : "Bike (make and model)"} value={f.vehicle} onChange={set("vehicle")} placeholder={type === "car" ? "e.g. silver Toyota Corolla 2012" : "e.g. Bajaj Boxer with delivery box"} />
            <Field id="plate" label="Plate number" value={f.plate} onChange={set("plate")} placeholder="e.g. KJA 482 DX" hint="Customers check this before they get in or hand over a parcel." />
            {type === "bike" && <p className="rounded-xl bg-danfo-soft p-3 text-[0.86rem]">Dispatch bikes on Maza-Maza carry parcels only. Carrying passengers gets your account closed.</p>}
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-[0.88rem] text-muted">Clear photos or PDFs. Wait for each one to say Received. Our team checks them before you can buy your first ticket.</p>
            <ul className="grid gap-2">
              {DOCS.map((d) => (
                <li key={d.key}>
                  {d.key === "selfie" ? (
                    <SelfieRow label={d.label} hint={d.hint} done={!!files.selfie} />
                  ) : (
                    <FileRow docKey={d.key} label={d.label} hint={d.hint} sent={files[d.key]} onSent={(f) => setFiles((p) => ({ ...p, [d.key]: f }))} />
                  )}
                </li>
              ))}
            </ul>
            <p className="text-[0.76rem] text-muted">Only you and the Maza-Maza review team can open these.</p>
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-[0.88rem] text-muted">Someone who knows you well and agrees to vouch for you. We&apos;ll call them to confirm.</p>
            <Field id="g-name" label="Guarantor's full name" value={f.gName} onChange={set("gName")} />
            <Field id="g-phone" label="Guarantor's phone number" type="tel" inputMode="tel" value={f.gPhone} onChange={set("gPhone")} placeholder="0802 000 0000" />
            <Field id="g-rel" label="How do you know them?" value={f.gRel} onChange={set("gRel")} placeholder="e.g. Uncle, former employer" />
          </>
        )}

        {step === 5 && (
          <>
            <dl className="divide-y divide-line rounded-2xl border-[1.5px] border-line bg-surface">
              {[
                ["Working as", type === "car" ? "Car driver" : "Dispatch rider"],
                ["Name", f.name],
                ["Phone", f.phone],
                ["NIN", f.nin ? `•••••••${f.nin.slice(-4)}` : ""],
                ["Vehicle", f.vehicle],
                ["Plate", f.plate.toUpperCase()],
                ["Documents", `${DOCS.filter((d) => files[d.key]).length} of ${DOCS.length} received`],
                ["Guarantor", `${f.gName} (${f.gRel})`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-[0.86rem] text-muted">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <label className="flex items-start gap-3 text-[0.88rem]">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4 accent-[var(--brand)]" />
              <span>
                These details are true. I agree to the{" "}
                <Link href="/terms#driver-rules" target="_blank" className="font-semibold text-brand underline">
                  Terms of Service
                </Link>
                , including that fares are agreed with customers in the app and can&apos;t be changed on the road
                {type === "bike" ? ", and that I never carry passengers on a dispatch bike" : ""}. I&apos;ve read the{" "}
                <Link href="/privacy" target="_blank" className="font-semibold text-brand underline">
                  Privacy Policy
                </Link>{" "}
                and agree to my ID, selfie and documents being checked.
              </span>
            </label>
          </>
        )}
      </main>

      <footer className="sticky bottom-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-xl grid-cols-[auto_minmax(0,1fr)] gap-2 px-4 py-3">
          {step === 0 ? (
            <Link href="/account" onClick={forgetPick} className="inline-flex min-h-[52px] items-center rounded-full border-[1.5px] border-line px-5 font-bold">
              Cancel
            </Link>
          ) : (
            <Button variant="ghost" size="lg" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          <Button size="lg" disabled={!valid} onClick={() => (step === 5 ? finish() : setStep(step + 1))}>
            {step === 5 ? "Send application" : "Continue"}
          </Button>
        </div>
      </footer>
      <Toaster audience="driver" />
    </div>
  );
}
