import { MAX_FILE_BYTES } from "@/lib/document-rules";
import { markSelfie, readDocument, saveDocument } from "@/lib/server/documents";
import { handle, HttpError, requireUser } from "@/lib/server/firebase-admin";

/** Saves one of your own documents: POST ?key=nin&name=slip.jpg with the file as the body. `key=selfie` has no body. */
export const POST = handle(async (req) => {
  const { uid } = await requireUser(req);
  const q = new URL(req.url).searchParams;
  const key = q.get("key") ?? "";
  if (key === "selfie") return Response.json({ uploadedAt: await markSelfie(uid) });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw new HttpError(413, "That file is too big. Send a photo instead.");
  const name = (q.get("name") ?? "").slice(0, 80) || "Document";
  return Response.json({ uploadedAt: await saveDocument(uid, key, name, Buffer.from(await req.arrayBuffer())) });
});

/**
 * Opens a document: your own, or anyone's if you're an admin. It goes as JSON, because download managers such as IDM
 * grab anything sent as a PDF and leave the page with an empty reply.
 */
export const GET = handle(async (req) => {
  const { uid: me, admin } = await requireUser(req);
  const q = new URL(req.url).searchParams;
  const uid = q.get("uid") ?? me;
  if (uid !== me && !admin) throw new HttpError(403, "You can't open this document.");
  const file = await readDocument(uid, q.get("key") ?? "");
  if (!file) throw new HttpError(404, "This document hasn't been uploaded.");
  return Response.json({ type: file.type, data: file.bytes.toString("base64") }, { headers: { "Cache-Control": "private, no-store" } });
});
