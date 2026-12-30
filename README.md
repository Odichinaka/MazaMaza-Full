# Maza-Maza web app

Ride hailing and dispatch where the customer and driver agree the fare. It covers **Rivers State**, starting from
Port Harcourt: the area lives in `src/lib/city.ts`, and the best-known landmarks in `src/lib/data/places.ts`.
Customers make an offer, drivers accept or counter, and drivers pay a **day ticket**
instead of commission. Ticket prices and limits are set in Admin → Settings.

Everything in it is real: accounts, offers, trips, payments, bank account names, ratings and positions
(`docs/data-model.md`). There is no demo mode and there are no stand-in people. It needs Firebase settings
(`.env.example`); a copy built without them opens a "This copy isn't connected" screen and nothing else.

## Run it

```bash
npm install
npm run dev:cloud   # with Google's local test programs (needs Java 21), nothing real is touched
npm run dev         # with the project in .env.local, which may be the live one
```

A new visitor signs up as a passenger, driver or rider with their phone or Google. On your own computer, with no SMS
key, the login code shows on screen instead of being texted.

- **Become a driver:** Account → *Drive or ride with Maza-Maza* → sign up. Approve the
  application at `/admin/drivers`, then switch to driver mode from the Account tab.
- **Switch back:** Driver Account → *Switch to passenger mode*.
- **Admin:** `/admin`, for accounts made admin with `npm run make-admin`. Fare rates and the fuel price are in Admin → Settings.

**Testing on a phone:** browsers only share location and the camera on secure pages, so plain
`http://192.168…` won't work. Run `npm run dev:phone` (HTTPS with a self-signed certificate on your
network), open `https://<your-computer's-IP>:3100` on the phone and accept the certificate warning.

**Booking options:** car classes (Economy, Comfort, SUV, Group, priced as a percentage over Economy in
Admin → Settings), rides now or scheduled up to a week ahead, and airport rides that work out the pickup time
from the flight. Scheduled trips send reminders (day before, hour before, time to leave, driver 2 minutes away)
from `src/lib/reminders.ts`, and reach the phone through the browser's notifications when it's allowed
(`src/lib/push.ts`). With the app closed, the server sends them (`node cron.mjs reminders`, every minute).

**The selfie check** (`src/lib/face.ts`) looks for one live face that turns its head, using Google's MediaPipe face
detector on the person's own phone. It proves someone is there, not who they are. The photo isn't saved or sent, and
MediaPipe's usage statistics to Google are blocked. Its files are copied to `public/face/` after `npm install`.

**Drivers' documents** (`src/lib/documents.ts`, `src/lib/server/documents.ts`): photos are shrunk on the phone, sent
with a progress bar, and kept in Firestore. Only the applicant and admins can open them, through
`/api/driver/documents`. A document counts as received only once the server has it, and an admin can approve someone only
when every file really opens. Applications from before 30 December 2026 kept file names only, so they show "Not
uploaded" and the driver is asked to add them.

**Who's near, and when they'll arrive** (`src/hooks/use-nearby.ts`, `src/hooks/use-tracking.ts`, `src/lib/eta.ts`):
counts and times come from the positions drivers' phones share, by road. With nobody online the app says so. A pickup from
"use my location" waits for a precise position and refuses one that's more than 250 m off. Phones stop sharing when the
driver leaves the browser (for Google Maps, say); the customer is then told how old the position is.

**Bank accounts** (`src/lib/server/payout.ts`): Paystack asks the bank whose account a number is. It's saved only if that
name shares a word with the driver's, and passengers see the bank's name for it. Needs `PAYSTACK_SECRET_KEY`; without it
drivers are told it can't be checked. Accounts saved before 30 December 2026 were never checked, and say so.

**Ratings** (`src/lib/server/ratings.ts`): a driver's stars are the plain average of what passengers gave, worked out by the
server. Until someone rates them they're "New". Drivers don't rate passengers.

**SOS** (`src/lib/server/push-events.ts`): texts `SAFETY_PHONES` and alerts every admin, then writes how many it reached on
the report. The app says exactly that. If it reached nobody, or doesn't hear within 15 seconds, it says to call 112.

**A trip ends** when the driver confirms they have the money. The passenger's "I've paid" only tells the driver.

**Maps, routes and fares** work without any keys:
- Street maps are OpenStreetMap via [OpenFreeMap](https://openfreemap.org) tiles and MapLibre. Its web
  worker is copied to `public/maplibre/` after `npm install` (`scripts/copy-public-files.mjs`).
- People can search for about 2,650 towns, villages, landmarks and roads across the state (`src/lib/server/places.ts`, from
  `data/places`), with room for spelling slips, or put a pin on the map (`src/components/map/pick-on-map.tsx`). The names
  come from OpenStreetMap, with the ones it's missing from Wikidata. Run `npm run places` every few months to pick up new
  ones. Where we only know roughly where a place is (Mile 3, say), choosing it opens the map to check the spot first.
- Road distances, times and the route line are worked out by the app itself (`src/lib/server/roads.ts`) from
  OpenStreetMap roads in `data/roads`, and cached on the device (`src/lib/routing.ts`). Run `npm run roads` every few
  months to pick up new roads.
- Some creek and island towns have no road to the rest of the state. The app says so to the passenger and the driver
  (`src/components/ui/road-notice.tsx`), and calls the distance, time and fare a guess.
- "Use my location" names your spot with [Photon](https://photon.komoot.io) (OpenStreetMap search).
- The recommended fare is in `src/lib/pricing.ts`: base + fuel (km ÷ km/L × pump price) + upkeep per km +
  driver's time per minute, plus rush hour, late night, an airport fee and a minimum fare. Times use the usual traffic for
  that hour, heavier in the city than outside it, not a live reading: that needs a paid map service.

## Screens

| Area | Routes |
| --- | --- |
| Landing | `/` |
| Sign up | `/signup` (passenger, driver or rider) → `/signup/passenger`, `/signup/driver` or `/signup/rider` (phone or Google) → `/signup/phone` → `/signup/verify` → `/welcome` (name) → `/welcome/verify` (+ `/camera` live selfie check) → `/welcome/location` → `/welcome/notifications` → `/welcome/pay` (passengers) · drivers and riders then get their own application at `/driver/signup` · `/welcome/role` asks people who made an account from Log in |
| Log in | `/login` (phone, Google or password) → `/login/phone` → `/login/verify` (Google is offered here too) · new Google users add a number at `/welcome` |
| Rider | `/ride` · `/ride/search` · `/ride/offer` · `/ride/request/[id]` · `/ride/trip/[id]` (+ `/chat`) · `/activity` (+ `/[id]`) · `/account` (+ `/profile`, `/places`, `/safety`) · `/notifications` · `/help` · `/ride/airport` (book around a flight) |
| Driver | `/driver/signup` · `/driver` offers · `/driver/trip/[id]` (+ `/chat`) · `/driver/ticket` · `/driver/wallet` · `/driver/earnings` · `/driver/account` (+ `/payout`, `/profile`) · `/driver/notifications` · `/driver/help` |
| Admin | `/admin` · `/admin/drivers` (+ `/[id]`) · `/admin/customers` · `/admin/trips` · `/admin/tickets` · `/admin/reports` · `/admin/settings` |
| Public | `/share/[id]` trip link: family follow a ride; a delivery's receiver sees where the rider is and when it arrives · `/live/[id]` someone's live location (shared from Account → Safety) · not-found page |

## Where things live

- `src/lib/types.ts`: domain types. `src/lib/firebase/model.ts` maps them to Firestore.
- `src/lib/store.ts`: what this phone knows (Zustand). `src/lib/firebase/sync.ts` keeps it and Firestore in step.
- `src/lib/server/`: everything that moves money or decides between two people, behind `src/app/api/`.
- `src/lib/config.ts`: default settings, cancel reasons, map keys.
- `src/components/map/`: `MapView` uses Google Maps when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
  is set (plus `NEXT_PUBLIC_GOOGLE_MAP_ID` for markers), otherwise the OpenStreetMap map (`real-map.tsx`),
  falling back to a simple drawn map of the city if the browser can't run it. Both draw the road route and your live position.
- `src/lib/pricing.ts`, `routing.ts`, `eta.ts`, `location.ts`: recommended fares, road routes, trip times,
  and the device's live position.
- `src/components/auth/`, `src/components/app/`: login screens and shared pieces
  (chat, notifications, help, profile, cancel/SOS sheets).
- `src/app/globals.css`: colour and type tokens (light and dark).

## Not built yet

- Checking a NIN or licence with the government databases. An admin looks at the documents for now.
- Live traffic, which needs a paid map service (Google Routes or Mapbox).
- Following a driver whose browser is in the background. Phones stop sharing then; a native app wouldn't.
