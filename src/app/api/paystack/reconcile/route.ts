import { timingSafeEqual } from "node:crypto";
import { reconcilePending } from "@/lib/server/wallet";

/**
 * Re-checks unfinished payments from the last 24 hours. Run it every few minutes from a scheduler
 * (Vercel Cron, Cloud Scheduler) with the header "Authorization: Bearer <CRON_SECRET>".
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await reconcilePending());
}

export const GET = POST;
