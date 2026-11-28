# Deploying Maza-Maza on Coolify

Two Coolify applications from this repo: the web app (Dockerfile at the root) and the route server
(`deploy/osrm`). Firebase rules and indexes are already live; redeploy them with `npm run deploy:rules`
or `npx firebase deploy --only firestore,database --project live`.

## Before you start

- The **MazaMaza** sender ID is approved for OTP on BulkSMSNigeria, and the SMS wallet has money. Production sends real
  texts, so without the sender ID nobody can log in.
- `.env.coolify` (next to this repo's `package.json`, not in git) holds every production setting. Fill in its four
  `TODO` lines: domain, Paystack live key, payment email, SOS phones.

## 1. The web app

1. Coolify → **New Resource → Application** → the private GitHub repo `JoshTheCodre/maza-maza-app` (connect Coolify's
   GitHub App and give it access to this repo), branch `main`.
2. **Build pack: Dockerfile.** Base directory `/`. Port **3000**.
3. **Domain:** `https://your-domain` (Coolify's Traefik issues the certificate).
4. **Environment Variables → Developer view:** paste all of `.env.coolify`. Tick **Build Variable** on every
   `NEXT_PUBLIC_…` line.
5. **Health check:** path `/api/health`.
6. **Deploy.** The first build takes a few minutes.

## 2. Scheduled tasks (on the web app)

| Command | Schedule | What it does |
|---|---|---|
| `node cron.mjs reconcile` | `*/5 * * * *` | Re-checks unfinished Paystack payments and credits wallets |
| `node cron.mjs reminders` | `* * * * *` | Scheduled-trip reminders and "time to leave" alerts |

## 3. The route server (road distances and trip times)

1. **New Resource → Application** → same repo, **base directory `/deploy/osrm`**, build pack Dockerfile, port **5000**.
   No domain needed: only the web app talks to it.
2. Deploy. The build downloads Nigeria's map data (about 600 MB) and cuts out Port Harcourt, so it needs a few GB
   of disk and about 2 GB of memory while it builds.
3. Copy its internal address from Coolify (for example `http://<service-name>:5000`) into the web app's
   `ROUTING_URL`, and redeploy the web app. Both must be on the same Coolify network (the default).
4. Rebuild it every month or two to pick up new roads.

Until it's set up, the app still works, using straight-line distance estimates.

## 4. After the first deploy

- **Make yourself an admin:** log in once with your phone, then on your computer run
  `npm run make-admin -- +2348030000000 --live`, then log out and back in. `/admin` opens.
- **Paystack:** the account is shared with MBGN, so leave its webhook pointing at MBGN. Maza-Maza confirms each
  payment when the driver comes back from checkout, and the reconcile task catches the rest within 5 minutes.
- **iPhone push alerts** work once people add Maza-Maza to their home screen (Share → Add to Home Screen).

## Updating

Push to `main` and press **Redeploy** in Coolify (or turn on automatic deploys). Changes to `NEXT_PUBLIC_…` values
need a redeploy, because they're baked in at build time.
