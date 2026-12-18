# Deploying Maza-Maza on Coolify

Two Coolify applications from this repo: the web app (Dockerfile at the root) and the route server
(`deploy/osrm`). Firebase rules and indexes are already live; redeploy them with `npm run deploy:rules`
or `npx firebase deploy --only firestore,database --project live`.

## Before you start

- `.env.coolify` (next to this repo's `package.json`, not in git) holds every production setting. Fill in its four
  `TODO` lines: domain, Paystack live key, payment email, SOS phones.
- Login codes: `.env.coolify` launches with `NEXT_PUBLIC_SMS_PROVIDER=firebase`, so Firebase sends them. Do the
  Firebase steps below first, or nobody can log in.

## 0. Firebase login texts (console.firebase.google.com → project maza-maza-fcb89 → Authentication)

1. **Sign-in method → Add new provider → Phone → Enable → Save.**
2. **Billing:** Firebase only sends real texts on the pay-as-you-go **Blaze** plan. If it asks, upgrade (bottom-left
   of the console, **Upgrade**) and set a budget alert. You pay per text sent; check the current price for Nigeria on
   Firebase's pricing page.
3. **Settings → SMS region policy → Allow → Nigeria** only, then **Save.** Texts to any other country are refused,
   which stops people running up your bill with foreign numbers.
4. **Settings → Authorized domains → Add domain:** your site's domain (without `https://`). `localhost` is already
   there for testing.
5. Optional, for testing without real texts: **Sign-in method → Phone → Phone numbers for testing**, add a made-up
   number such as `+234 801 000 0001` with code `123456`. It never sends a text and always accepts that code.

The app also waits 30 seconds between codes, and Firebase adds its own invisible "not a robot" check and limits.

**Switching to BulkSMSNigeria later** (once it approves MazaMaza for OTP and the SMS wallet has money): in Coolify set
`NEXT_PUBLIC_SMS_PROVIDER=bulksms` (a Build Variable) and redeploy. People keep the same accounts: one account per
phone number, whichever service texted the code.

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
