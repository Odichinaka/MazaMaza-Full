# Deploying Maza-Maza on Coolify

One Coolify application from this repo: the web app (Dockerfile at the root). Firebase rules and indexes are already live; redeploy them with `npm run deploy:rules`
or `npx firebase deploy --only firestore,database --project live`.

## Before you start

- `.env.coolify` (next to this repo's `package.json`, not in git) holds every production setting. Fill in its
  `TODO` lines: domain, eBulkSMS login email and API key, Paystack live key, payment email, SOS phones.
- Texts: login codes and SOS alerts go through eBulkSMS (step 0). Firebase isn't used for texts, so its phone sign-in
  can stay off.

## 0. Texts (eBulkSMS)

1. The account must be verified by eBulkSMS, or it answers `ACCOUNT_NOT_VERIFIED`. The sender name needs no approval:
   texts arrive under one of eBulkSMS's own names.
2. Set `EBULKSMS_USERNAME` (the login email) and `EBULKSMS_API_KEY` (from https://www.ebulksms.com/users/api).
3. Send one real text with those settings: `node scripts/test-sms.mjs 08012345678`.
4. **Keep units topped up.** A short text to MTN took 4 units (24 Dec 2026). With none left, login codes and SOS texts
   both stop. Turn on the low-units alert in the eBulkSMS profile.

The app limits codes to one every 30 seconds and 5 an hour per number, and 20 an hour per network.

With the two eBulkSMS lines empty, texts go through BulkSMSNigeria instead, which needs an approved sender ID.

## 1. The web app

1. Coolify → **New Resource → Application** → the private GitHub repo `JoshTheCodre/maza-maza-app` (connect Coolify's
   GitHub App and give it access to this repo), branch `main`.
2. **Build pack: Dockerfile.** Base directory `/`. Port **3000**.
3. **Domain:** `https://your-domain` (Coolify's Traefik issues the certificate).
4. **Environment Variables → Developer view:** paste all of `.env.coolify`. Tick **Build Variable** on every
   `NEXT_PUBLIC_…` line.
5. **Health check:** path `/api/health`.
6. **Deploy.** The first build takes a few minutes.

**Google sign-in:** Firebase console → Authentication → Settings → Authorized domains → add the site's domain (for example
`mazamaza.useqitt.app`). The Google provider is already on. Until the domain is there, the button says Google isn't
available and to use a phone number.

## 2. Scheduled tasks (on the web app)

| Command | Schedule | What it does |
|---|---|---|
| `node cron.mjs reconcile` | `*/5 * * * *` | Re-checks unfinished Paystack payments and credits wallets |
| `node cron.mjs reminders` | `* * * * *` | Scheduled-trip reminders and "time to leave" alerts |

## 3. Road routes (nothing to set up)

The app works out road distances, times and the route line itself, from the roads packed in `data/roads`. Run
`npm run roads` every few months to pick up new roads, then commit the file. It covers Rivers State and about 10 km
around it. `npm run places` does the same for the places people can search for, in `data/places`.

A separate OSRM server is optional, for example for a much bigger area:

1. **New Resource → Application** → same repo, **base directory `/deploy/osrm`**, build pack Dockerfile, port **5000**.
   No domain needed: only the web app talks to it.
2. Deploy. The build downloads Nigeria's map data (about 600 MB) and cuts out Rivers State, so it needs a few GB
   of disk and about 2 GB of memory while it builds.
3. Copy its internal address from Coolify (for example `http://<service-name>:5000`) into the web app's
   `ROUTING_URL`, and redeploy the web app. Both must be on the same Coolify network (the default).
4. Rebuild it every month or two to pick up new roads. If it stops answering, the app goes back to its own routes.

## 4. After the first deploy

- **Make yourself an admin:** log in once with your phone, then on your computer run
  `npm run make-admin -- +2348030000000 --live`, then log out and back in. `/admin` opens.
- **Paystack:** the account is shared with MBGN, so leave its webhook pointing at MBGN. Maza-Maza confirms each
  payment when the driver comes back from checkout, and the reconcile task catches the rest within 5 minutes.
- **iPhone push alerts** work once people add Maza-Maza to their home screen (Share → Add to Home Screen).

## Updating

Push to `main` and press **Redeploy** in Coolify (or turn on automatic deploys). Changes to `NEXT_PUBLIC_…` values
need a redeploy, because they're baked in at build time.
