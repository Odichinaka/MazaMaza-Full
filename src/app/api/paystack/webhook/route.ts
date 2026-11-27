import { handleWebhook } from "@/lib/server/wallet";

/**
 * Paystack calls this when a payment succeeds. The signature is checked against the raw body, and the event
 * only prompts a fresh /transaction/verify call; nothing in the webhook itself credits money.
 * Set the URL in Paystack → Settings → API Keys & Webhooks to https://<your domain>/api/paystack/webhook.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 256 * 1024) return new Response("Too large", { status: 413 });
  try {
    const { accepted } = await handleWebhook(raw, req.headers.get("x-paystack-signature"));
    return new Response(accepted ? "ok" : "bad signature", { status: accepted ? 200 : 401 });
  } catch (err) {
    console.error("Paystack webhook:", err);
    return new Response("error", { status: 500 });
  }
}
