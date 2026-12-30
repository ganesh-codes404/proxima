# Bengaluru region data

Made by the pipeline in `pipeline/`. Do not edit these files by hand: change `pipeline/regions/bengaluru.toml` and run the pipeline again.

- `region.json`: map area, starting neighbourhoods and data versions, read by `src/content/regions.ts`.
- `travel/<square>.json`: areas reachable on clear roads in every 15 minutes up to 3 hours, by car and two-wheeler, for the starting points in each 10 km square.
- `closures.json`: roads the map marks as closed at certain hours, and roads closed to motorcycles, with how Valhalla handles each.
- `darkness.json`: town light at each destination from the 2025 sky glow and from a second model, Hotham's rule, its level, and how much satellite light grew since 2014.
- `darkness.pmtiles`: the darkness overlay, as map tiles at zooms 4 to 8.
- `horizon.json`: how high the land stands in every direction around each destination.
- `provenance.json`: every source, version, licence, command and checksum.

`region.json`, `travel/` and `closures.json` are made from OpenStreetMap data, © OpenStreetMap contributors, and are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

`horizon.json` is produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. [Licence](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N10_00_E076_00_DEM/INFO/eula_F.pdf).

`darkness.json` and `darkness.pmtiles` are made from the [World Atlas of Artificial Night Sky Brightness](https://doi.org/10.5880/GFZ.1.4.2016.001) (Falchi and others, [2016](https://doi.org/10.1126/sciadv.1600377)), under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): non-commercial use only. It is raised to 2025 by the growth of light in [NASA Black Marble VNP46A4](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VNP46A4), which is free and open. The second model is the rule of [Hotham 2026, Darkest Skies](https://doi.org/10.5281/zenodo.23757708), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), run on the same 2025 light.
