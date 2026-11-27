import { handle, requireUser } from "@/lib/server/firebase-admin";
import { handleEvent } from "@/lib/server/push-events";

/** The browser saved a change the other person should hear about. The server reads it and sends the push. */
export const POST = handle(async (req) => {
  const caller = await requireUser(req);
  const body = (await req.json().catch(() => null)) as { type?: unknown; id?: unknown } | null;
  await handleEvent(caller, body?.type, body?.id);
  return Response.json({ ok: true });
});
