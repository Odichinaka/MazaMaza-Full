"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { AdminPage } from "@/components/admin/admin-shell";
import { DocumentTile } from "@/components/admin/document-tile";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/display";
import { VEHICLE_LABEL } from "@/lib/config";
import { docStatus, isFile } from "@/lib/documents";
import { capitalise, clock, dayLabel, firstName } from "@/lib/format";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toasts";

export default function ApplicationReview() {
  const { id } = useParams<{ id: string }>();
  const s = useStore();
  const a = s.applications.find((x) => x.id === id);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  // Which files the server really has. The application's own word isn't enough to approve someone on.
  const [there, setThere] = useState<Record<string, boolean>>({});
  const onSeen = useCallback((key: string, ok: boolean) => setThere((t) => ({ ...t, [key]: ok })), []);

  if (!a) {
    return (
      <AdminPage title="Application not found">
        <Link href="/admin/drivers" className="font-bold text-brand">
          Back to drivers
        </Link>
      </AdminPage>
    );
  }
  const lacking = a.documents.filter((d) => docStatus(d) === "missing" || (isFile(d.key) && there[d.key] === false));
  const checking = a.documents.some((d) => isFile(d.key) && there[d.key] === undefined);

  return (
    <AdminPage
      title={a.name}
      sub={`${VEHICLE_LABEL[a.vehicleType]} · ${a.city} · sent ${dayLabel(a.submittedAt)}, ${clock(a.submittedAt)}`}
      action={
        <Link href="/admin/drivers" className="inline-flex items-center gap-1 text-[0.88rem] font-bold text-brand">
          <ChevronLeft size={16} aria-hidden /> All drivers
        </Link>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={a.status === "pending" ? "counter" : a.status === "approved" ? "accept" : "lost"}>{a.status === "pending" ? "Waiting for review" : a.status}</Pill>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="grid content-start gap-2">
          <h2 className="font-bold">Documents</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {a.documents.map((d) => (
              <DocumentTile key={d.key} uid={a.id} doc={d} onSeen={onSeen} />
            ))}
          </ul>
        </section>
        <section className="grid content-start gap-3">
          <h2 className="font-bold">Details</h2>
          <dl className="divide-y divide-line rounded-2xl border-[1.5px] border-line bg-surface">
            {[
              ["Phone", a.phone],
              ["NIN", a.nin ?? "Not recorded"],
              ["Licence number", a.licence ?? "Not recorded"],
              ["Vehicle", capitalise(a.vehicle)],
              ["Plate", a.plate],
              ["Guarantor", `${a.guarantor.name} (${a.guarantor.relationship})`],
              ["Guarantor phone", a.guarantor.phone],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-3.5 py-2.5">
                <dt className="text-[0.86rem] text-muted">{k}</dt>
                <dd className="text-right font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="grid gap-1.5 rounded-2xl bg-surface-2 p-3.5 text-[0.86rem]">
            <li>☐ NIN slip shows {a.nin ?? "their NIN"}, and the same name as the licence</li>
            <li>☐ Licence class fits the vehicle ({a.vehicleType === "bike" ? "Class A" : "Class B"})</li>
            <li>☐ Plate in the photo matches {a.plate}</li>
            <li>☐ Guarantor called and confirmed</li>
          </ul>
          {a.note && <p className="rounded-xl bg-lost-bg p-3 text-[0.86rem] text-lost">{a.note}</p>}
          {a.status === "pending" && !rejecting && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={lacking.length > 0 || checking}
                onClick={() => {
                  s.reviewApplication(a.id, "approved");
                  toast("admin", `${a.name} is approved and can buy a day ticket.`);
                }}
              >
                Approve driver
              </Button>
              <Button variant="danger" onClick={() => setRejecting(true)}>
                Ask for changes
              </Button>
            </div>
          )}
          {lacking.length > 0 && a.status === "pending" && (
            <p className="text-[0.8rem] text-lost">
              {`Not uploaded: ${lacking.map((d) => d.label).join(", ")}. This can't be approved yet. ${firstName(a.name)} can add ${lacking.length === 1 ? "it" : "them"} from their driver screen.`}
            </p>
          )}
          {rejecting && (
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                s.reviewApplication(a.id, "rejected", note.trim());
                toast("admin", `${a.name} was asked to fix the application.`);
                setRejecting(false);
              }}
            >
              <label htmlFor="reject-note" className="text-[0.85rem] font-bold">
                What should they fix? (sent by SMS)
              </label>
              <textarea id="reject-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="rounded-xl border-[1.5px] border-line bg-surface p-3 outline-none focus:border-brand" placeholder="e.g. The licence photo is blurred. Send a clear photo." />
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={note.trim().length < 5}>
                  Send request
                </Button>
                <Button variant="ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </AdminPage>
  );
}
