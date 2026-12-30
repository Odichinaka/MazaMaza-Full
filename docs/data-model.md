# Maza-Maza data model (Firebase)

Firebase Auth holds accounts, Firestore the shared data, and the Realtime Database drivers' live GPS. Next.js API routes do
anything that moves money or decides between two people. There is no demo mode: a build without the `NEXT_PUBLIC_FIREBASE_*`
settings says it isn't connected.

The screens use a zustand store (`src/lib/store.ts`). `src/lib/firebase/sync.ts` fills it from live Firestore queries and
writes its changes back. The screens talk in "me" and "other" (the signed-in person versus anyone else); Firestore stores real
user ids, converted in `src/lib/firebase/model.ts`.

## Sign-in

`NEXT_PUBLIC_SMS_PROVIDER` (a build setting) picks who texts the code.

**`firebase`** (not used on the live site): Firebase Authentication does it all in the browser: `signInWithPhoneNumber` with an invisible
reCAPTCHA, then `confirm(code)`. Needs the Phone provider, an SMS region policy and the site's domain in Authorized
domains. `/api/auth/send-code` is shut in this mode.

**`bulksms`** (default, and what the live site uses):

1. `POST /api/auth/send-code` texts a 6-digit code (`src/lib/server/sms.ts`): through eBulkSMS when `EBULKSMS_USERNAME` and `EBULKSMS_API_KEY` are set, otherwise BulkSMSNigeria's OTP route. Only an HMAC of the code is stored, in `otp/{2348030000000}`.
2. `POST /api/auth/verify-code` checks it, finds or creates the Firebase user for that phone and returns a custom token.
3. The browser signs in with `signInWithCustomToken`. Firebase Auth holds the session from then on, and the ID token guards Firestore and the API.

Limits: one code every 30 s and 5 an hour per number, 20 an hour per network, 5 tries per code, codes last 10 minutes. With no `BULKSMSNIGERIA_API_TOKEN` (development) the code is shown on screen instead of texted.

One account per phone number either way: Firebase's phone sign-in signs in the user who already has that number, and
`verify-code` looks the number up (`getUserByPhoneNumber`) before creating a user. Switching provider keeps everyone's
account.

**Google** is the other way in, offered on /login, /signup and the code screen for when a text doesn't
come. It uses `signInWithPopup`, so it needs the Google provider on and the site's domain in Authorized domains.

- A new Google user gives a phone number at /welcome. It's saved in `users/{uid}.phone` but not checked, so it's only for
  reaching them. Never log anyone in by that field.
- Firebase can't tell that a Google account and a phone number are one person. They become one account only when the
  owner connects them in Account → Profile: "Connect Google" (`linkWithPopup`) or "Verify it to log in with your phone too"
  (`POST /api/auth/link-phone`, which checks a code first). A number that already has a named account can't be taken.
- /welcome also offers the other way in, for someone who picked the wrong one. Going from Google to phone removes the
  empty Google account first (`POST /api/auth/leave-empty`; it refuses if the account has a name or a phone).
- If a phone account has a password on an unchecked email, and Google is then used with that same email, Firebase keeps
  the account but drops its password and phone login, to stop takeovers. The owner verifies the number again in Profile.

Optional password: from Account → Password, the account's email and a password are linked to the same Firebase user (`linkWithCredential` with `EmailAuthProvider`). /login/password then uses `signInWithEmailAndPassword`. Changing or removing the password re-checks the current one first. Firebase holds the password; the store only keeps a marker that one is set. Enable the Email/Password provider in the Firebase console.

Admins have the custom claim `admin: true`: `npm run make-admin -- +2348030000000` (add `--live` for the real project).

## Hosting (Coolify)

The app runs as one long-lived Node server in Docker behind Traefik, and can run as several containers: no state is kept in memory (code limits, payments and matches all live in Firestore). All configuration is environment variables (see `.env.example`). `FIREBASE_SERVICE_ACCOUNT` takes the key JSON or its base64.

- Paystack webhook: `https://<domain>/api/paystack/webhook`.
- Coolify scheduled task, every 10 minutes: `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/paystack/reconcile`.

## Firestore collections

| Collection | Holds (type in `src/lib/types.ts`) | Who writes |
|---|---|---|
| `users/{uid}` | Private account: name, phone, email, saved places, emergency contacts, last offers, `suspended` | The person; admins set `suspended` |
| `drivers/{uid}` | `DriverPublic` + `status`, `online`, `balance`, `ratingSum` | The driver (profile, online, none→pending); admins (status); server (balance, stars, bank account) |
| `drivers/{uid}/wallet/{id}` | `WalletEntry` | Server only |
| `drivers/{uid}/ratings/{tripId}` | `{ stars, at }`, one per trip, behind the driver's average | Server only |
| `payoutChecks/{uid}` | When a driver last checked bank accounts, for the hourly limit | Server only (no rule allows access) |
| `drivers/{uid}/tickets/{date-vehicle}` | `DayTicket`, one per day per vehicle type | Server only |
| `applications/{uid}` | `DriverApplication`, with the NIN and licence number. A document has `uploadedAt` once its file is with us | The applicant while pending; admins; server (a document received) |
| `driverFiles/{uid}_{key}` | A document's type, size and time (`FileDoc`); the file itself is in `parts/*`, up to 900 KB each | Server only (no rule allows access) |
| `requests/{id}` | `RideRequest` + `customerUid`, copies of both places, pickup `geohash` | The customer (create, raise, cancel, expire); server (matched) |
| `bids/{id}` | `Bid` + `driverUid`, `customerUid` | The driver (create, update, withdraw); the customer (decline); server (won/lost) |
| `trips/{id}` | `Trip` + `customerUid`, `driverUid`, `members`, copies of both places | Server creates; both people update within their role |
| `messages/{id}` | `ChatMessage` + `senderUid`, `members` | Either person on the trip |
| `reports/{id}` | `Report` + `fromUid`; for SOS, `alerted` (how many people were reached) | Anyone signed in creates; admins resolve; server (`alerted`) |
| `liveShares/{id}` | `LiveShare` + `ownerUid` | The owner; anyone with the id can read it |
| `payments/{reference}` | Wallet top-ups (`PaymentDoc`) | Server only |
| `config/settings` | `Settings` (ticket prices, fares) | Admins |
| `otp/*`, `otpIp/*` | Login codes and send counts | Server only (no rule allows access) |

The rules are in `firestore.rules`, and the composite indexes in `firestore.indexes.json`.

## Realtime Database

`driverLocations/{uid}` = `{ lat, lng, g (geohash), at, accuracy }`. A driver who's online or on a trip writes it every 5 seconds as they move, and at least every minute when parked. It's removed when they stop or disconnect. Customers read it to see who's near (within 15 km, seen in the last 3 minutes) and to follow the driver on their trip. Rules: `database.rules.json`. The index on `g` there only makes the search lighter; it works without.

## Server routes (Admin SDK, `src/lib/server/*`)

| Route | Does |
|---|---|
| `POST /api/auth/send-code`, `/verify-code` | Login codes (above) |
| `POST /api/auth/link-phone`, `/leave-empty` | Adds a checked number to a Google account; removes an unfinished Google account |
| `POST /api/trips/accept` | Transaction: checks the request is open and the bid active, creates the trip, marks the request matched and the other bids lost |
| `POST /api/wallet/topup` | Starts a Paystack checkout (card, USSD) or a Pay-with-Transfer account |
| `POST /api/wallet/verify` | Asks Paystack (`/transaction/verify`) and credits the wallet once, if paid in full in NGN |
| `POST /api/wallet/ticket` | Transaction: takes the ticket price from the balance and issues today's ticket |
| `POST /api/paystack/webhook` | HMAC-SHA512 signature check, then settles like `/verify`. Paystack → Settings → Webhooks |
| `POST /api/paystack/reconcile` | Re-checks unfinished payments from the last 24 h (`Authorization: Bearer $CRON_SECRET`) |
| `POST /api/driver/documents?key=` | Saves one of your own documents: a JPEG or PDF up to 3 MB, checked by its first bytes. Refused once you're approved |
| `GET /api/driver/documents?uid=&key=` | Opens a document, for its owner or an admin |
| `GET /api/driver/payout` | The banks Paystack can check |
| `POST /api/driver/payout` | Asks the bank whose account it is (12 times an hour each); with `save`, writes `payout` to the driver |
| `GET /api/share/{tripId}` | Public trip tracking, without payout details or user ids. Has the driver's position while the trip is on |

Only `/transaction/verify` credits money. The webhook and a driver returning from checkout just prompt that check. The pattern is ported from the MBGN project's `server/payments.js`.

## Local development

```
npm run dev:cloud     # emulators (Auth 9099, Firestore 8080, Database 9000, UI 4000) + next dev on 3100
npm run dev           # the project in .env.local, which may be the live one
```

The emulators keep their data in `.firebase-data/`. With the emulators, each browser tab keeps its own sign-in, so one window can be a customer in one tab and a driver in another.

## Push notifications

Web Push with the app's own VAPID keys (no Firebase Cloud Messaging). `public/sw.js` shows the alert, unless the app
is already on screen. Devices register at sign-in or from the Notifications page (`POST /api/push/subscribe`) and
are removed at sign-out.

| Collection | Holds | Who writes |
|---|---|---|
| `pushSubs/{hash of endpoint}` | `{ uid, admin, endpoint, keys }` per device | Server only |
| `pushLog/{key}` | One per alert sent, so nothing goes out twice | Server only |

What triggers a push: a bid (to the customer), the customer accepting (to the driver), trip stage changes, payment
and rating, chat messages, application decisions, wallet credits, scheduled-trip reminders
(`POST /api/push/reminders` every minute) and SOS (texts `SAFETY_PHONES` and alerts every admin). The browser only
names the record (`POST /api/push/event`); the server reads it, checks the caller is part of it and writes the words.

## Routing

`GET /api/places?q=text&near=lat,lng` finds places in Rivers State by name from `data/places` (`src/lib/server/places.ts`), and
`?at=lat,lng` says which town and local government a spot is in.

`GET /api/route?from=lng,lat&to=lng,lat` works out the road route from `data/roads` (`src/lib/server/roads.ts`). If
`ROUTING_URL` is set, that OSRM server (`deploy/osrm`) is asked first.
