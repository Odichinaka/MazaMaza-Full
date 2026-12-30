// Drivers' and riders' documents (NIN slip, licence, papers, vehicle photo), kept in Firestore under driverFiles.
// No security rule opens that collection, so browsers can't reach it at all: every read and write comes through
// /api/driver/documents, which checks who's asking. A Firestore record holds 1 MiB, so files are split into parts.

import { COL, type ApplicationDoc, type FileDoc } from "@/lib/firebase/model";
import { FILE_KEYS, MAX_FILE_BYTES } from "@/lib/document-rules";
import type { DriverDocument } from "@/lib/types";
import { adminDb, HttpError } from "./firebase-admin";

const PART_BYTES = 900_000;

const isFileKey = (key: string): key is DriverDocument["key"] => (FILE_KEYS as readonly string[]).includes(key);
const fileRef = (uid: string, key: string) => {
  if (!isFileKey(key) || !/^[A-Za-z0-9]{6,128}$/.test(uid)) throw new HttpError(400, "Bad request.");
  return adminDb().collection(COL.driverFiles).doc(`${uid}_${key}`);
};

/** What the file really is, from its first bytes. The name and type a browser claims don't count. */
function kindOf(b: Buffer): "image/jpeg" | "application/pdf" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

/** Marks a document as received on the person's application, if they've already sent one. */
async function markReceived(uid: string, key: DriverDocument["key"], fileName: string, uploadedAt: number) {
  const ref = adminDb().collection(COL.applications).doc(uid);
  await adminDb().runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data() as ApplicationDoc | undefined;
    if (!a) return;
    tx.update(ref, { documents: a.documents.map((d) => (d.key === key ? { ...d, status: "uploaded", fileName, uploadedAt } : d)) });
  });
}

export async function saveDocument(uid: string, key: string, name: string, bytes: Buffer): Promise<number> {
  const ref = fileRef(uid, key);
  if (!bytes.length) throw new HttpError(400, "That file is empty.");
  if (bytes.length > MAX_FILE_BYTES) throw new HttpError(413, "That file is too big. Send a photo instead.");
  const type = kindOf(bytes);
  if (!type) throw new HttpError(415, "Send a photo or a PDF.");

  const [old, application] = await Promise.all([ref.get(), adminDb().collection(COL.applications).doc(uid).get()]);
  // Once someone's approved, what we checked is what stays on file.
  if (old.exists && application.get("status") === "approved") throw new HttpError(409, "This document has already been checked. Contact support to change it.");

  const uploadedAt = Date.now();
  const batch = adminDb().batch();
  const count = Math.ceil(bytes.length / PART_BYTES);
  for (let i = 0; i < count; i++) batch.set(ref.collection("parts").doc(`${uploadedAt}-${i}`), { data: bytes.subarray(i * PART_BYTES, (i + 1) * PART_BYTES) });
  batch.set(ref, { uid, key, type, size: bytes.length, parts: count, uploadedAt } satisfies FileDoc);
  await batch.commit();

  // The file it replaces isn't needed any more.
  const parts = await ref.collection("parts").listDocuments();
  await Promise.all(parts.filter((p) => !p.id.startsWith(`${uploadedAt}-`)).map((p) => p.delete()));
  await markReceived(uid, key as DriverDocument["key"], name, uploadedAt);
  return uploadedAt;
}

export async function readDocument(uid: string, key: string): Promise<{ type: string; bytes: Buffer } | null> {
  const ref = fileRef(uid, key);
  const meta = (await ref.get()).data() as FileDoc | undefined;
  if (!meta) return null;
  const parts = await adminDb().getAll(...Array.from({ length: meta.parts }, (_, i) => ref.collection("parts").doc(`${meta.uploadedAt}-${i}`)));
  if (parts.some((p) => !p.exists)) return null;
  return { type: meta.type, bytes: Buffer.concat(parts.map((p) => p.get("data") as Buffer)) };
}

/** Someone who did the live selfie check after applying: note it on their application. There's no photo to keep. */
export async function markSelfie(uid: string): Promise<number> {
  const at = (await adminDb().collection(COL.users).doc(uid).get()).get("faceCheckedAt") as number | undefined;
  if (!at) throw new HttpError(409, "Do the live selfie check first.");
  await markReceived(uid, "selfie", "Live selfie check passed", at);
  return at;
}
