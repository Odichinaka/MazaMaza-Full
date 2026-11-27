// Scheduled jobs, run inside the app container by Coolify's Scheduled Tasks:
//   node cron.mjs reconcile   every 5 minutes: re-checks unfinished Paystack payments and credits wallets
//   node cron.mjs reminders   every minute: scheduled-trip reminders and "time to leave" alerts
// Both call the running server on localhost with CRON_SECRET.
const jobs = { reconcile: "/api/paystack/reconcile", reminders: "/api/push/reminders" };
const job = process.argv[2];
if (!jobs[job]) {
  console.error(`Usage: node cron.mjs ${Object.keys(jobs).join("|")}`);
  process.exit(2);
}
if (!process.env.CRON_SECRET) {
  console.error("CRON_SECRET isn't set.");
  process.exit(2);
}
const port = process.env.PORT || 3000;
const res = await fetch(`http://127.0.0.1:${port}${jobs[job]}`, { method: "POST", headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
console.log(job, res.status, await res.text());
process.exit(res.ok ? 0 : 1);
