# Bengaluru region data

Made by the pipeline in `pipeline/`. Do not edit these files by hand: change `pipeline/regions/bengaluru.toml` and run the pipeline again.

- `region.json`: map area, starting neighbourhoods and data versions, read by `src/content/regions.ts`.
- `travel/<square>.json`: areas reachable on clear roads in every 15 minutes up to 3 hours, by car and two-wheeler, for the starting points in each 10 km square.
- `closures.json`: roads the map marks as closed at certain hours, and roads closed to motorcycles, with how Valhalla handles each.
- `provenance.json`: every source, version, licence, command and checksum.

Made from OpenStreetMap data, © OpenStreetMap contributors. These files are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
