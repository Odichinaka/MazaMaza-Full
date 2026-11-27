/** For Docker and Coolify health checks: answers 200 while the server is up. */
export function GET() {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
