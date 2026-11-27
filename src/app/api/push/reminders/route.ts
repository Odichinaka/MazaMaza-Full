import { timingSafeEqual } from "node:crypto";
import { sendReminders } from "@/lib/server/push-events";

/**
 * Reminders for scheduled trips. Run every minute from a scheduler (Coolify scheduled task) with
 * "Authorization: Bearer <CRON_SECRET>".
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await sendReminders());
}

export const GET = POST;
