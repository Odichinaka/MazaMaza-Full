# Places in Rivers State

`rivers.json` lists the towns, villages, landmarks, businesses and roads people can search for, and the shape of each
local government. `src/lib/server/places.ts` reads it.

It is made from [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors, and is
available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). People's homes are left out.

Places OpenStreetMap doesn't have (D-Line, Trans Amadi and about 155 more, with ids starting `wd-`) come from
[Wikidata](https://www.wikidata.org), which is public domain (CC0). Its positions aren't all right, so
`scripts/lib/wikidata.mjs` drops the clearly wrong ones and prints which it left out for being in doubt. The ones nothing
else backs up end in `1`: they're rough, and people check the spot on the map before the place is used.

A few are put right by hand, each with its reason: `BY_HAND` and `WRONG` in `scripts/build-places.mjs`, and `WRONG` in
`scripts/lib/wikidata.mjs`. Still missing from both: Waterlines, Artillery, Garrison (only Garrison Road), and the town of
Tombia near Buguma.

To pick up new places, run `npm run places` and commit the changed files (it also writes `src/lib/data/rivers.json`, the
outline of the state). To cover another state, change `STATE` in `scripts/build-places.mjs`, then run `npm run roads` too.

A place that's missing can be added on [openstreetmap.org](https://www.openstreetmap.org) by anyone, and arrives the next
time this is run. Until then people can choose the spot on the map.
