"use client";

import { Camera, CircleAlert, CircleCheck, LoaderCircle, Upload } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SelfieCamera } from "@/components/auth/selfie-camera";
import { docStatus, isFile, sendSelfieCheck, uploadDocument, type DocKey, type SentFile } from "@/lib/documents";
import { capitalise } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { DriverApplication, VehicleType } from "@/lib/types";

/** What each document is called and should show, for a car or a motorbike. */
export const docsFor = (type: VehicleType): { key: DocKey; label: string; hint: string }[] => [
  { key: "nin", label: "NIN slip or card", hint: "Front side, all four corners visible" },
  { key: "licence", label: "Driver's licence", hint: type === "bike" ? "Class A, for motorbikes" : "Class B, for cars" },
  { key: "vehicle_papers", label: type === "bike" ? "Motorbike papers" : "Car papers", hint: "Registration and road-worthiness" },
  { key: "selfie", label: "Selfie", hint: "A live check with your camera" },
  { key: "vehicle_photo", label: type === "bike" ? "Photo of your motorbike" : "Photo of your car", hint: type === "bike" ? "Show the plate and your delivery box" : "Show the plate number clearly" },
];

const box = (done: boolean, failed = false) => `flex w-full items-center gap-3 rounded-2xl border-[1.5px] p-3 text-left ${failed ? "border-danger bg-surface" : done ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-ink"}`;

function Row({ icon, label, sub, action }: { icon: ReactNode; label: string; sub: ReactNode; action?: string }) {
  return (
    <>
      <span className="grid size-10 flex-none place-items-center rounded-xl bg-surface-2">{icon}</span>
      <span className="min-w-0 flex-1">
        <b className="block text-[0.92rem]">{label}</b>
        {sub}
      </span>
      {action && <span className="text-[0.82rem] font-bold text-brand">{action}</span>}
    </>
  );
}

const small = "block truncate text-[0.78rem] text-muted";

/** One document to send. It only counts as done once the server has it. */
export function FileRow({ docKey, label, hint, sent, onSent }: { docKey: DocKey; label: string; hint: string; sent?: SentFile; onSent: (f: SentFile) => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;

  const send = (file: File) => {
    setError(null);
    setProgress(0);
    uploadDocument(docKey, file, setProgress)
      .then(onSent)
      .catch((e: Error) => setError(e.message))
      .finally(() => setProgress(null));
  };

  return (
    <label className={`relative overflow-hidden ${box(!!sent && !busy, !!error)} ${busy ? "" : "cursor-pointer"}`}>
      <Row
        icon={busy ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : error ? <CircleAlert size={20} className="text-danger" aria-hidden /> : sent ? <CircleCheck size={20} className="text-brand" aria-hidden /> : <Upload size={18} aria-hidden />}
        label={label}
        sub={
          error ? (
            <small role="alert" className="block text-[0.78rem] font-semibold text-danger">
              {error}
              {sent ? " The one you sent before is still on file." : ""}
            </small>
          ) : (
            <small className={small} aria-live="polite">
              {busy ? (progress >= 1 ? "Saving…" : progress > 0 ? `Sending ${Math.round(progress * 100)}%` : "Getting it ready…") : sent ? `Received · ${sent.name}` : hint}
            </small>
          )
        }
        action={busy ? undefined : error ? "Try again" : sent ? "Change" : "Upload"}
      />
      {busy && <i aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left bg-brand transition-transform" style={{ transform: `scaleX(${progress})` }} />}
      <input
        type="file"
        accept="image/*,application/pdf"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Choosing the same file again after a failure should count as a new try.
          e.target.value = "";
          if (file) send(file);
        }}
      />
    </label>
  );
}

/** The live selfie check, as one of the documents. */
export function SelfieRow({ label, hint, done, onDone }: { label: string; hint: string; done: boolean; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" disabled={done} onClick={() => setOpen(true)} className={box(done)}>
        <Row
          icon={done ? <CircleCheck size={20} className="text-brand" aria-hidden /> : <Camera size={18} aria-hidden />}
          label={label}
          sub={<small className={small}>{done ? "Live selfie check passed" : hint}</small>}
          action={done ? undefined : "Start"}
        />
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Selfie check" className="fixed inset-0 z-50 overflow-auto">
          <SelfieCamera
            onClose={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              onDone?.();
            }}
          />
        </div>
      )}
    </>
  );
}

const TONE = { verified: "text-accept", rejected: "text-lost", uploaded: "text-counter", missing: "text-lost" } as const;

/** A sent application's documents: what we have, and a way to add anything that never reached us. */
export function MyDocuments({ app }: { app: DriverApplication }) {
  const checked = useStore((s) => !!s.customer.faceCheckedAt);
  const [error, setError] = useState(false);
  const missing = app.documents.filter((d) => docStatus(d) === "missing");
  const info = docsFor(app.vehicleType);
  const selfie = () => sendSelfieCheck().then(() => setError(false), () => setError(true));
  return (
    <section id="documents" className="grid gap-2">
      <h2 className="font-bold">Documents</h2>
      {missing.length > 0 && (
        <>
          <p className="rounded-xl bg-counter-bg px-3 py-2.5 text-[0.86rem] text-counter">
            <b>{missing.length === 1 ? "One document hasn't reached us." : `${missing.length} documents haven't reached us.`}</b> {app.status !== "approved" && <>We can&apos;t approve you without {missing.length === 1 ? "it" : "them"}. </>}Add {missing.length === 1 ? "it" : "them"} here.
          </p>
          <ul className="grid gap-2">
            {missing.map((d) => {
              const i = info.find((x) => x.key === d.key)!;
              return (
                <li key={d.key}>
                  {isFile(d.key) ? (
                    // The server marks it on the application, which updates this list.
                    <FileRow docKey={d.key} label={i.label} hint={i.hint} onSent={() => {}} />
                  ) : checked ? (
                    <button type="button" onClick={selfie} className={box(false, error)}>
                      <Row icon={<CircleCheck size={20} aria-hidden />} label={i.label} sub={<small className={small}>{error ? "That didn't go through. Try again." : "You've passed the live check"}</small>} action="Add" />
                    </button>
                  ) : (
                    <SelfieRow label={i.label} hint={i.hint} done={false} onDone={selfie} />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {missing.length < app.documents.length && (
        <ul className="divide-y divide-line rounded-2xl border-[1.5px] border-line bg-surface">
          {app.documents
            .filter((d) => docStatus(d) !== "missing")
            .map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="text-[0.9rem]">{info.find((x) => x.key === d.key)?.label ?? d.label}</span>
                <span className={`inline-flex items-center gap-1.5 text-[0.8rem] font-bold ${TONE[docStatus(d)]}`}>
                  {d.status === "verified" && <CircleCheck size={16} aria-hidden />}
                  {d.status === "uploaded" ? "Being checked" : capitalise(d.status)}
                </span>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
