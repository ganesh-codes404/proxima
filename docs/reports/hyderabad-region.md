# Phase 10: Hyderabad (built, 29 December 2026)

Phase 10 asked whether Hyderabad could work with no change to the app's code, which tests whether the design works for any city. It now has a Plan screen like Bengaluru's, made by the same pipeline from its own settings file. Getting there found three things that only worked for one city:

1. **How the pipeline found the city.** The old rule used land that OpenStreetMap marks as built-up, and Hyderabad's map marks too little of it. On 29 December 2026 you approved a satellite settlement grid in its place, and both cities now use it.
2. **One line of app code.** The place list's glow picture took its position from Hyderabad's hand-made map area. It now has a fixed area of its own.
3. **Links that ran together.** For a town far from both cities, the screen offers one link per city. With two cities that can plan, they ran together as "Plan a trip from HyderabadPlan a trip from Bengaluru". They are now separate list items.

Hyderabad has no checked place yet, so its Plan screen says so, as Bengaluru's does. Its nine drafts are listed in development and never suggested.

## How the pipeline finds the city

**The problem.** The old rule took land OpenStreetMap marks as residential, commercial, industrial or retail. It joined patches less than 300 m apart and kept the piece that holds the city's point. Hyderabad's map has far less land marked this way. A first run gave it 12 starting points.

| | Hyderabad | Bengaluru |
| --- | --- | --- |
| Land marked built-up within 60 km of the city's point | 255 km² | 659 km² |
| Named suburbs, quarters and neighbourhoods within 15 km | 1,281 | 1,131 |
| Share of them inside the old built-up area (patches joined at 300 m) | 12% | 69% |
| ... joined at 1 km | 47% | 97% |
| Share of them inside the urban centre, the new rule | **97%** | **96%** |

**The new rule.** The city is the urban centre that holds its point, in the European Commission's Global Human Settlement Layer: GHS-SMOD R2023A, 2020 grid, 30-arcsecond cells, CC BY 4.0. In the UN Statistical Commission's words: "An urban centre (or a high density cluster) consists of contiguous grid cells with a density of at least 1,500 inhabitants per km2. An urban centre has population of at least 50,000. Gaps in this cluster are filled and edges are smoothed. If needed, cells that are 50% built-up can be added." That is from its [2020 background document](https://unstats.un.org/unsd/statcom/51st-session/documents/BG-Item3j-Recommendation-E.pdf), page 6. Starting points are still OpenStreetMap's named places, at least 3 km apart (decision D4). Code: `pipeline/cosmos_pipeline/settlement.py`.

- **Why 2020.** R2023A was published in 2023, so its 2025 and 2030 grids cannot be observations.
- **What wasn't confirmed.** The JRC's documentation sites redirected to an outage page on 28 and 29 December 2026. So the definition is quoted from the UN document. The licence is as stated on the [AWS registry](https://registry.opendata.aws/ghs-smod/), and the Earth Engine catalogue says reuse is authorised with acknowledgement. The file's checksum is the one taken at the first download, and a later download that differs is refused.
- **How cells join.** Urban-centre cells join only where they share an edge. Cells meeting at a corner stay apart.

| Starting points | Hyderabad | Bengaluru |
| --- | --- | --- |
| Urban centre | 870 km² | 919 km² |
| Starting points | 62 | 72 (104 by the old rule) |
| Share of the urban centre within 2 km of one | 76% | 77% |
| Farthest any part of the urban centre is from one | 4.7 km | 5.4 km |

**Distances to the nearest starting point.** In Hyderabad: Kukatpally 2.0 km, Miyapur 0.2 km, Gachibowli 0.5 km, HITEC City 0.8 km, Secunderabad 1.3 km, LB Nagar 0.8 km and Kompally 2.1 km. In Bengaluru: Whitefield 0 km, Electronic City 0.7 km, Yelahanka 0 km and Koramangala 1.2 km.

**What Bengaluru gives up.** Bengaluru's points changed: 40 of the 104 stayed, and 32 are new. Neither list had been reviewed. Some outlying villages that the old rule pulled in are now outside the city. Sarjapur town is 11.3 km from the nearest point and Hoskote 9.0 km. "Use my location" plans only within 10 km of a point, so it won't plan from Sarjapur. Anyone there can still pick a starting neighbourhood from the list.

## Hyderabad's run

| Step | Result |
| --- | --- |
| Extracts | Geofabrik's southern and western zones of 26 December 2026, each MD5 matching Geofabrik's, cut to 74.5° to 82.5° E, 13.4° to 21.4° N and merged: 255 MB |
| Routing tiles | Built in about a minute, in Hyderabad's own folder |
| Starting neighbourhoods | 62, in 16 squares of 10 km, [waiting for review](../reviews/hyderabad-origins.md) |
| Reachable areas | Map area 75.8° to 81.1° E, 15.2° to 19.6° N, wholly inside India. 16 travel files, 2.3 MB in all |
| Map data coverage | Every area a car reaches in 3 hours lies at least 5 km inside the two extracts' outlines, so Chhattisgarh and Odisha are not needed. The travel step now checks this for every region and refuses to go on otherwise |
| Night closures | None mapped. The Outer Ring Road is mapped as closed to motorcycles, and the two-wheeler routes avoid it |
| Darkness | Overlay for the map area. The change since 2014 needed a second NASA tile, h26v07 |
| Horizons | For the nine drafts, from 35 Copernicus elevation tiles. No draft has land higher than 5.3° above its horizon. The highest is The Breeze, to the south-west, 0.8 km away. The app's horizon file is empty until a place is published |
| Trips to check by hand | [16 trips](../reviews/hyderabad-trips.md), with OSRM's time beside each. Ours are a little shorter, as in Bengaluru: 102 minutes to Ranganayak Sagar against OSRM's 119 |

## The nine drafts, for review only

The drafts are listed as leads at their records' positions, so they get travel times, darkness and horizons in `research/generated/hyderabad/`. None of it reaches the app. The atlas level at each matches its record. Five lie in areas whose satellite light has risen by half or more since 2014: Forest Trek Park, The Breeze, Haritha Valley View Resort, Munnanur and Ranganayak Sagar. The atlas, from 2014 data, may understate their sky glow now.

| Draft | Atlas level | Car, from the city's point | From starting points |
| --- | --- | --- | --- |
| Forest Trek Park, Manchirevula | 4 | 16 min | 5 to 54 min |
| The Breeze, Ananthagiri Hills | 3 | 60 min | 51 to 94 min |
| Haritha Valley View Resort, Ananthagiri Hills | 3 | 62 min | 52 to 96 min |
| Singoor state hotel | 3 | 73 min | 47 to 92 min |
| Haritha Hotel, Edupayala | 3 | 75 min | 48 to 99 min |
| Haritha Hotel, Ranganayak Sagar | 3 | 106 min | 79 to 125 min |
| Munnanur Jungle Resort, Amrabad | 2 | 107 min | 94 to 130 min |
| Vijay Vihar, Nagarjuna Sagar | 3 | 131 min | 106 to 148 min |
| Domalapenta rooms, Amrabad | 3 | 142 min | 128 to 162 min |

Times are for clear roads. The leads step, which screens leads and finds map candidates, was not run for Hyderabad. Its sheet would have replaced the hand-written [review sheet](../reviews/hyderabad.md), and the pipeline now refuses to do that.

## What else changed in the pipeline

- **Several map extracts per region.** Each is cut to the region's box, then they are merged, so an object on a state border counts once.
- **Separate routing tiles for each region.** Bengaluru's tiles were moved into their own folder after a check that they still match. They were not rebuilt.
- **Review sheets are protected.** The pipeline refuses to overwrite a sheet it did not write.
- **Leads can give a position** when they have no map record.
- **Tests cover every region.** The settings, output and provenance tests run once for each region file.

## The app

- `src/content/regions.ts`: Hyderabad's entry now reads the pipeline's `region.json`, as Bengaluru's does. This is content.
- **`src/lib/map/region.ts`, one line of code.** `REGION`, the area of the place list's pre-made glow picture, read Hyderabad's hand-made map area. Once that area came from the pipeline, the picture would have been misplaced. `REGION` is now the same box as a fixed value, and no longer reads any region.
- **`src/lib/ui/PlaceList.svelte`, the links to each city.** Each is now its own list item, side by side where they fit. A test renders the screen for Pune and checks both links. This bug existed before, but only showed with two cities that can plan, so the browser check found it.
- **`src/lib/ui/PlanScreen.svelte`, a credit.** The sources section now credits the Global Human Settlement Layer for both cities, as its licence asks. This comes from the new data source, not from Hyderabad.

## The drafts' re-checks

The roadmap expected the drafts' checks to have expired. They were made on 19 December 2026 and hold until 19 June 2027, so none is due yet. When they are due, someone has to make calls or visits.
