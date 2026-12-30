# Places in Rivers State

`rivers.json` lists the towns, villages, landmarks, businesses and roads people can search for, and the shape of each
local government. `src/lib/server/places.ts` reads it.

It is made from [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors, and is
available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). People's homes are left out.

To pick up new places, run `npm run places` and commit the changed files (it also writes `src/lib/data/rivers.json`, the
outline of the state). To cover another state, change `STATE` in `scripts/build-places.mjs`, then run `npm run roads` too.

A place that's missing can be added on [openstreetmap.org](https://www.openstreetmap.org) by anyone, and arrives the next
time this is run. Until then people can choose the spot on the map.
