# Port Harcourt roads

`port-harcourt.bin` holds the roads of Port Harcourt and about 40 km around it, packed for `src/lib/server/roads.ts`.

It is made from [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors, and is
available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/).

To pick up new roads, run `npm run roads` and commit the changed file. It downloads about 50 MB and takes under a minute.
To cover another city, change `BOX` in `scripts/build-roads.mjs`.
