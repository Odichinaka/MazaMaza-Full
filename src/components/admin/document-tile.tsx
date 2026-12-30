"use client";

import { ExternalLink, FileText, ImageOff, LoaderCircle, ScanFace } from "lucide-react";
import { useEffect, useState } from "react";
import { Pill } from "@/components/ui/display";
import { Sheet } from "@/components/ui/sheet";
import { docStatus, isFile, openDocument } from "@/lib/documents";
import { clock, dayLabel } from "@/lib/format";
import type { DriverDocument } from "@/lib/types";

const TONE = { missing: "lost", uploaded: "counter", verified: "accept", rejected: "lost" } as const;
const WORD = { missing: "Not uploaded", uploaded: "To check", verified: "Verified", rejected: "Rejected" } as const;

type Loaded = { state: "loading" | "none" | "failed" } | { state: "here"; url: string; pdf: boolean };

/**
 * One document on an application, opened from the server. `onSeen` says whether it's really there: what the
 * application claims isn't enough to approve someone on.
 */
export function DocumentTile({ uid, doc, onSeen }: { uid: string; doc: DriverDocument; onSeen: (key: string, there: boolean) => void }) {
  const [file, setFile] = useState<Loaded>({ state: "loading" });
  const [open, setOpen] = useState(false);
  const [tries, setTries] = useState(0);
  const { key, uploadedAt } = doc;
  const asFile = isFile(key);

  useEffect(() => {
    if (!asFile) return;
    let url: string | undefined;
    let alive = true;
    openDocument(uid, key)
      .then((blob) => {
        if (!alive) return;
        onSeen(key, !!blob);
        if (!blob) return setFile({ state: "none" });
        url = URL.createObjectURL(blob);
        setFile({ state: "here", url, pdf: blob.type === "application/pdf" });
      })
      .catch(() => alive && setFile({ state: "failed" }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [uid, key, asFile, uploadedAt, tries, onSeen]);

  const claimed = docStatus(doc);
  const status = asFile && file.state === "none" ? "missing" : claimed;
  const frame = "grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-xl bg-surface-2 text-muted";
  const note = !asFile
    ? claimed === "missing"
      ? "No live check yet"
      : "Live selfie check passed. The photo isn't kept."
    : status === "missing"
      ? "Not uploaded"
      : uploadedAt
        ? `${doc.fileName ?? "Document"} · ${dayLabel(uploadedAt)}, ${clock(uploadedAt)}`
        : (doc.fileName ?? "");

  return (
    <li className="grid gap-2 rounded-2xl border-[1.5px] border-line bg-surface p-3">
      {!asFile ? (
        <div className={frame}>
          <ScanFace size={28} aria-hidden />
        </div>
      ) : file.state === "here" ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Open ${doc.label}`} className={`${frame} hover:brightness-95`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private file held in this tab, which next/image can't load */}
          {file.pdf ? <span className="grid justify-items-center gap-1 text-[0.8rem] font-bold"><FileText size={28} aria-hidden /> Open PDF</span> : <img src={file.url} alt={doc.label} className="size-full object-cover" />}
        </button>
      ) : file.state === "failed" ? (
        <button
          type="button"
          onClick={() => {
            setFile({ state: "loading" });
            setTries(tries + 1);
          }}
          className={`${frame} text-[0.84rem] font-bold text-danger`}
        >
          Couldn&apos;t load. Try again
        </button>
      ) : (
        <div className={frame}>{file.state === "loading" ? <LoaderCircle size={24} className="animate-spin" aria-label="Loading" /> : status === "missing" ? <ImageOff size={28} aria-hidden /> : <FileText size={28} aria-hidden />}</div>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <b className="block text-[0.9rem]">{doc.label}</b>
          <small className="block truncate text-[0.76rem] text-muted">{note}</small>
        </span>
        <Pill tone={TONE[status]}>{WORD[status]}</Pill>
      </div>
      {file.state === "here" && (
        <Sheet open={open} onClose={() => setOpen(false)} title={doc.label}>
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          {!file.pdf && <img src={file.url} alt={doc.label} className="max-h-[68dvh] w-full rounded-xl bg-surface-2 object-contain" />}
          <a href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-line font-bold hover:border-ink">
            <ExternalLink size={18} aria-hidden /> {file.pdf ? "Open the PDF" : "Open full size"}
          </a>
        </Sheet>
      )}
    </li>
  );
}
