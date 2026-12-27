# Bengaluru travel times: Phase 2 report

27 December 2026. Made from OpenStreetMap data up to 26 December 2026, 21:21 UTC, with Valhalla 3.9.3. Every number below comes from files the pipeline wrote, listed in [provenance.json](../../src/content/regions/bengaluru/provenance.json).

## In short

- **104 starting neighbourhoods,** chosen from the map and **waiting for your review** in [bengaluru-origins.md](../reviews/bengaluru-origins.md).
- **Map area:** 75.4° to 80.2° E, 10.8° to 15.4° N. That is everything a car reaches in 3 hours from any starting point, plus 10 km. It lies wholly inside India, and the app's own test checks this.
- **Two-wheelers:** Valhalla's motorcycle option, capped at 80 km/h. It never used a road the map closes to motorcycles, including the Bengaluru-Mysuru expressway. The scooter option did, and from some starting points it found no way at all.
- **Night closures:** the map tags 9 roads as closed to some vehicles at night. Valhalla obeyed every one it could be tested on. **The highways through Bandipur are not tagged,** so Cosmos needs its own list of closures, with official sources.
- **Times lean short:** on 14 trips they are 9% to 16% below OSRM's empty-road times. The hand check in [bengaluru-trips.md](../reviews/bengaluru-trips.md) is waiting for you.

## Starting neighbourhoods

The method is in [CITY_INTELLIGENCE.md](../CITY_INTELLIGENCE.md) section 3. Two changes were needed once real data arrived.

**Villages the city has grown around count too.** OpenStreetMap tags many places on the edge of the city as villages, not neighbourhoods. With neighbourhoods only, parts of the city were 14 km from a starting point.

| Candidates | Starting points | Homes within 2 km | Homes within 3 km | Farthest home |
| --- | --- | --- | --- | --- |
| Suburbs, quarters, neighbourhoods | 65 | 50% | 69% | 13.9 km |
| Plus villages and hamlets inside the built-up area | 104 | 74% | 96% | 5.7 km |

"Homes" is land the map marks as residential: 258 km² of the 799 km² built-up area. The map does not mark every home, so these shares are a guide.

**Well-known names come first.** Taking the places nearest the centre first let obscure names win over well-known ones, and Whitefield, Hebbal and Yeswanthpur were missing. Places with a Wikidata or Wikipedia link are now taken first. Indiranagar still loses to Halasuru, about 2 km away. The review can change that.

**The built-up area comes from the map, not satellite light.** CITY_INTELLIGENCE.md planned night-time satellite light, which arrives in Phase 3. Land the map marks as homes, offices, shops and industry works now, and it can be compared with the satellite light then.

The 2 km question in CITY_INTELLIGENCE.md section 10: with 3 km spacing, 74% of homes lie within 2 km of a starting point and 96% within 3 km. Closer spacing would need decision D4 changed.

## Reachable areas and the map area

- Areas reachable in every 15 minutes up to 3 hours, by car and by two-wheeler, from all 104 starting points: 24 files, one per 10 km square, up to 248 KB each and 3.2 MB in all. ARCHITECTURE.md estimated 50 to 300 KB a file.
- To get there, the outlines are smoothed more for longer trips: 250 m at 15 minutes, up to 3 km at 3 hours, which is a pixel or two on a phone showing the whole area. The areas stay within 0.6% of Valhalla's own sizes, and their outlines move by at most 3.4% of the area. They are stored as encoded polylines, the compact text Google and Valhalla use for lines.
- Each area contains the one before it, and a test checks this.

**Open question:** destination experiences, 3 hours or more away, can lie outside the map area. The destination rules require a destination to lie on its region's map. Decide when the first such lead is found: widen the map, or exempt that group.

## Travel times to leads

Clear roads, by car, from the city's point and across all starting points. These are leads, not destinations: nothing about them is confirmed.

| Lead | From the city's point | From any starting point | Warning |
| --- | --- | --- | --- |
| Hotel Mayura Pine Top, Nandi Hills | 63 min, 62 km | 31 to 94 min | Last 1.5 km private to motor vehicles. The map says only vehicles going to the guest house may use it |
| Devarayanadurga | 63 min, 73 km | 45 to 96 min | |
| Mayura Pavithra, Yediyur | 75 min, 93 km | 56 to 116 min | The map has the restaurant, not the cottages |
| Hotel Mayura Sangama, Mekedatu | 84 min, 100 km | 64 to 132 min | |
| Bheemeshwari camp | 97 min, 105 km | 79 to 143 min | |
| Vainu Bappu Observatory, Kavalur | 2 h 24 min, 194 km | 2 h to 2 h 48 min | |
| Galibore Nature Camp | 5 h 10 min, 107 km | 4 h 50 min to 6 h | Last 7.5 km on dirt tracks, 3.6 km of them marked private. Valhalla drives tracks at 2 km/h, so this time means nothing. The map calls it "Galibore Fishing Camp" |
| Hotel Mayura Bharachukki | No map record | | The falls are 1.8 km away and are not used instead |

The full table, by car, motorcycle and scooter from every starting point, is in `research/generated/bengaluru/travel-to-leads.json`. The app never reads it.

## Two-wheelers compared

| | Motorcycle option (chosen) | Scooter option |
| --- | --- | --- |
| Time against the car, middle value | 5% longer | 13% longer |
| Trips with no route found | None of 735 | 8: seven from Panathur, one from Dr. Shivaram Karanth Layout |
| Bengaluru-Mysuru expressway (NH275), closed to motorcycles | Kept off it | Kept off it |
| NH183A, closed to motorcycles | Kept off it | Drove 7 km of it |
| Valhalla's label | Beta | Avoids major roads unless a country allows them |

Both are capped at 80 km/h, India's legal maximum for motorcycles, which include scooters.

## Night closures in the map data

Each closure was tested with the vehicle it applies to, once while the road is open and once while it is closed.

| Road | Closed to | Hours | Length | Valhalla |
| --- | --- | --- | --- | --- |
| NICE Road | Motorcycles | 10 pm to 5 am | 82.8 km | Obeys |
| NH948, near 11.60° N, 77.13° E | All motor vehicles | 9 pm to 6 am | 24.1 km | Obeys |
| NICE Expressway | Motorcycles | 10 pm to 5 am | 22.6 km | Obeys |
| NICE slip roads | Motorcycles | 10 pm to 5 am | 19.4 km | Obeys |
| Goubert Avenue, Puducherry | All motor vehicles | 6 pm to 7 am | 1.5 km | Obeys |
| Three short pieces near NICE Road | Motorcycles | 10 pm to 5 am | Under 0.2 km | Unclear: too short to test properly |

**What the map lacks.** NH766 and NH181 through Bandipur have no time-based closure tags. One piece of NH181 has `access:conditional=permit`, which gives no hours, and a state highway nearby has `access=permit`. Valhalla will route through Bandipur at night. Before the planning engine (Phase 6), Cosmos needs its own list of night closures, each with an official source, as CITY_INTELLIGENCE.md section 6 anticipated.

**One quirk.** On a test trip that never left one stretch of a closed road, Valhalla ignored the closure. Trips that entered the road were refused.

The details are in [closures.json](../../src/content/regions/bengaluru/closures.json).

## How good are the times?

- **Against OSRM,** a second router on the FOSSGIS server, with empty roads: Cosmos is 9% to 16% shorter on the 14 trips that avoid Galibore's tracks.
- **Why they lean short:** a top speed caps every road, so India's lower limits on two-lane roads are not applied. Those limits are 70 km/h for cars and 60 for two-wheelers, while Valhalla's usual speed on a rural two-lane state highway is 75. The app already says "at least".
- **What decides it** is the hand check against a maps app. If the times prove too short, Valhalla can be given India's own speed for each kind of road. That is a settings file, not a code change.

## Waiting for you

1. **Review the starting neighbourhoods** in [bengaluru-origins.md](../reviews/bengaluru-origins.md). Look closely at the two Hegganahallis and two Judicial Layouts.
2. **Check 16 trips by hand** in [bengaluru-trips.md](../reviews/bengaluru-trips.md), at a quiet hour. Then run `cd pipeline && uv run pytest`.

## For later phases

- A reviewed list of night closures with official sources, starting with Bandipur, before Phase 6.
- India's speeds per kind of road, if the hand check shows the times are too short.
- The map area against destinations 3 hours or more away.
- Galibore's last stretch and Bharachukki's position, at the call to each place.
