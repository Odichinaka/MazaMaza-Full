# Rivers State roads

`rivers.bin` holds the roads and tracks of Rivers State and about 10 km around it, packed for `src/lib/server/roads.ts`.
Islands and creek towns with their own roads are in it as separate networks.

It is made from [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors, and is
available under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/).

To pick up new roads, run `npm run roads` and commit the changed file. It downloads about 65 MB and takes about a minute.
The area comes from `src/lib/data/rivers.json`, which `npm run places` makes.
