"use client";

// Sending and opening drivers' documents. Photos are shrunk on the phone first, so they go up quickly on a slow
// connection and take little room; that also drops the hidden details phones add, such as where a photo was taken.

import { FILE_KEYS, MAX_FILE_BYTES } from "./document-rules";
import { idToken } from "./firebase/auth";
import type { DocStatus, DriverDocument } from "./types";

export type DocKey = DriverDocument["key"];
/** A document that reached us: the name it had, and when. */
export interface SentFile {
  name: string;
  at: number;
}

export const isFile = (key: DocKey) => (FILE_KEYS as readonly string[]).includes(key);

/**
 * A document's real state. Applications from before 30 Dec 2026 say "uploaded" when only the file's name was kept, so
 * without an upload time it counts as missing.
 */
export const docStatus = (d: DriverDocument): DocStatus => (d.uploadedAt ? d.status : "missing");

const API = "/api/driver/documents";
const TARGET_BYTES = 700_000;
const MIN_SIDE = 300;

const unreadable = () => new Error("We can't open that photo. Take a new one, or choose a JPG.");

function decode(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(unreadable());
    };
    img.src = url;
  });
}

async function shrink(file: File): Promise<Blob> {
  const img = await decode(file);
  if (Math.min(img.naturalWidth, img.naturalHeight) < MIN_SIDE) throw new Error("That picture is too small to read. Take a clear photo.");
  let smallest: Blob | null = null;
  for (const [side, quality] of [[1800, 0.82], [1800, 0.68], [1500, 0.6], [1200, 0.55]]) {
    const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    const c = canvas.getContext("2d");
    if (!c) throw unreadable();
    // See-through pictures would turn black.
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob) throw unreadable();
    smallest = blob;
    if (blob.size <= TARGET_BYTES) break;
  }
  return smallest!;
}

async function prepare(file: File): Promise<Blob> {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!pdf) return shrink(file);
  if (file.size > MAX_FILE_BYTES) throw new Error("That PDF is over 3 MB. Take a photo of the page instead.");
  return file;
}

/** Sends one document. `onProgress` gets 0 to 1. Rejects with a message to show, and nothing counts as sent. */
export async function uploadDocument(key: DocKey, file: File, onProgress: (share: number) => void): Promise<SentFile> {
  const body = await prepare(file);
  const token = await idToken();
  if (!token) throw new Error("Sign in again, then send it.");
  const at = await new Promise<number>((resolve, reject) => {
    // fetch can't say how much has gone up, so this uses the older request.
    const x = new XMLHttpRequest();
    x.open("POST", `${API}?key=${key}&name=${encodeURIComponent(file.name.slice(0, 80))}`);
    x.setRequestHeader("Authorization", `Bearer ${token}`);
    x.responseType = "json";
    x.timeout = 120_000;
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      const r = x.response as { uploadedAt?: number; error?: string } | null;
      if (x.status === 200 && r?.uploadedAt) resolve(r.uploadedAt);
      else reject(new Error(r?.error ?? "That didn't go through. Try again."));
    };
    x.onerror = () => reject(new Error("No connection. Check your internet and try again."));
    x.ontimeout = () => reject(new Error("That took too long. Try again where the signal is better."));
    x.send(body);
  });
  return { name: file.name, at };
}

/** Notes a live selfie check on an application that's already been sent. */
export async function sendSelfieCheck() {
  // The check is saved to the account a moment before this, so give it time to land.
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${API}?key=selfie`, { method: "POST", headers: { Authorization: `Bearer ${await idToken()}` } }).catch(() => null);
    if (res?.ok) return;
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error("That didn't go through. Try again.");
}

/** Opens a document. Null when it was never uploaded. */
export async function openDocument(uid: string, key: DocKey): Promise<Blob | null> {
  const res = await fetch(`${API}?uid=${encodeURIComponent(uid)}&key=${key}`, { headers: { Authorization: `Bearer ${await idToken()}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Couldn't load this document.");
  const { type, data } = (await res.json()) as { type: string; data: string };
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type });
}
