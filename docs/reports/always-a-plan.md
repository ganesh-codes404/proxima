# Phase 11: always a plan (built, 29 December 2026)

Until now the Plan screen could suggest only checked places, and there are none yet in either city, so it planned nothing. You asked for a plan that doesn't depend on other people having checked a place. On 29 December 2026 you approved this phase. It changes the second half of decision D7, "Dark areas show only on the overlay": the Plan screen may now suggest the darkest areas within reach, always as areas and never as places to stop.

Now every starting neighbourhood gets a plan in both cities:

1. **Checked places come first,** as before, in their own list. With none published, the screen says "No checked places near Hyderabad yet" and explains why.
2. **The darkest areas within reach** follow: one for each longest trip up to 3 hours. Each has its best night, how long the trip takes and a full trip plan. Each also says "Nobody has checked a place to stop here".
3. **Your own spot.** A place the person already knows they can be at night, such as a farm or a booked stay. They choose it on the map or type its position. It gets the same plan, labelled "Cosmos has not checked this spot", and it stays on their device.

Unchecked named places are still never suggested: Bengaluru's 12 leads and Hyderabad's 9 drafts. The finished site's check confirms none of them is in it.

## What an area is

An area is a square of 6 by 6 cells of the 2015 atlas, about 5.5 km a side, judged by the median of its 36 cells. A single cell would point at one dark field. A square is wide enough to hold villages, farms and stays where someone may be allowed to stop.

For each starting point, way of travelling and longest trip of 45, 90 and 180 minutes, the pipeline's new `areas` step picks the darkest square whose middle the trip reaches on clear roads. Trips stay under 3 hours, because longer trips need a confirmed stay (D8) and an area has none. The step leaves out:

- squares whose middle, or the road the trip ends on, is inside land OpenStreetMap marks as protected, military or reserved forest, or within 1 km of its edge. Without this margin, one Hyderabad area's middle was 20 m from a tiger reserve;
- squares with no road within 2 km of their middle, where the trip would end somewhere else.

A square that other choices already use wins if it is at most 10% brighter, by judgement. Fewer areas then need a forecast. This and the 1 km margin took Hyderabad from 98 areas to 73.

Each area is named after the nearest town or village on the map, as "Around Chamapur" within 6 km, or otherwise "7 km from Kundaram". Restricted land within 4 km is named on the card with what to do, for example: "The map marks Cauvery North WLS, a wildlife sanctuary, about 2 km away: do not go into it at night unless you have booked an official stay". Map boundaries are approximate, so this is a caution, not a guarantee.

| | Hyderabad | Bengaluru |
| --- | --- | --- |
| Squares in the map area, and those clear of restricted land | 9,523, 8,947 | 8,827, 7,994 |
| Areas chosen | 73 | 89 |
| Trips to them, all routed with their path | 372 | 432 |
| Choices left with no area | 0 | 0 |
| Atlas level 1, 2 and 3 | 4, 31, 38 | 16, 25, 48 |
| Darkest | Around Gangaram, 0.039 × a natural sky's brightness | Around Shiradi, 0.027 × |
| Night lights may have risen since 2014 | 70 of 73 | 89 of 89 |
| Areas with restricted land named nearby | 3, all wildlife sanctuaries | 17: wildlife sanctuaries, reserved forest, national parks |
| Nearest restricted land to any area | 1.06 km | 1.02 km |

Almost every area's night lights may have risen since 2014, so each card warns that the area may be brighter than the 2015 data shows.

### Plans from the browser check

| Starting from | Longest trip | Areas, by car |
| --- | --- | --- |
| Kukatpally, Hyderabad | 3 hours, next 7 nights | A: Around Rajilapur, 45 minutes. B: Around Chamapur, 1 hour 30 minutes. C: Around Sullali, 2 hours 50 minutes |
| Whitefield, Bengaluru | 3 hours, this weekend | A: Around Tattanapalli. B: 8 km from Kundukottai. C: Around Siddavandlapalle. Two carry the Cauvery North sanctuary warning |

A trip plan to an area says when to leave, includes the evening traffic allowance, and says when to reach the area. It also tells the person to "Stop only where you are allowed to be at night", what to bring and when to head back. It ends with the Before-you-go list: "Nobody has checked this area. Stop only where you are allowed to be at night: a stay you have booked, or land whose owner has agreed. Never stop on a forest road or at a closed gate."

## Your own spot

- **Choosing it.** "Choose it on the map", then a tap, or a position typed as a maps app copies it ("17.385, 78.487"). It must be inside the region's map area. Positions are kept to 3 decimal places, about 100 m.
- **Privacy.** The spot stays on the device: in the address after the # sign, which browsers never send, and in the browser's storage. Its weather is asked for by its 10 km square, as Tonight asks for a town's. "Check live traffic" sends the maps app only the spot.
- **What is known.** Darkness comes from the new darkness grid. The trip is read from the reachable areas, so it is a 15-minute range ("Between 1 hour and 1 hour 15 minutes"), and only within 3 hours. Beyond that the screen says Cosmos cannot plan the trip. Its route is not worked out, so night closures and the rush-hour allowance are unknown, and the plan says so. So is its horizon.
- **Staying the night.** The spot counts as an overnight stay only when the person says they are staying. A spot that may be 3 hours away is planned only then, as decision D8 requires for any trip that long. Otherwise its card says to choose "Yes, staying the night" if they are.

## The darkness grid

The app could judge darkness only at places the pipeline knew. A spot can be anywhere, so the darkness step now writes `darkness-grid.bin`: the atlas value of every cell of the map area. Hyderabad's grid is 642 by 534 cells, 733 KB. Bengaluru's is 582 by 546 cells, 680 KB. Values are coded in 16 bits on a logarithmic scale, accurate to within 0.013%. A test checks the grid against every lead's value. After them comes the change in night lights since 2014 for each square. That needed more NASA Black Marble tiles for 2014 and 2025: h25v06 and h26v06 for Hyderabad, and h26v07, h25v08 and h26v08 for Bengaluru.

The map box's edges don't fall on the atlas grid, so the grid starts at the cell holding the box's north-west corner.

## Weather

Areas are added to `weather-points.json`, after published destinations: 162 areas in 124 weather squares. The Plan screen asks for all of a region's points in one request, so the request never shows where the person starts. If a forecast is missing, the plan uses the typical share of clear nights and says so, as for destinations.

## Files

**Pipeline:** `cosmos_pipeline/areas.py` (new, the `areas` step between horizon and leads), `darkness.py` (the grid), `__main__.py`, tests in `tests/test_areas.py` (new) and `tests/test_outputs.py`.

**App:** `src/lib/regions/areas.ts`, `src/lib/map/grid.ts`, `src/lib/weather/points.ts`, `src/lib/plan/open.ts` and `src/lib/ui/OpenCard.svelte` (all new). Also changed: the planner (`types.ts`, `candidates.ts`, `access.ts`, `words.ts`, `itinerary.ts` and `plan.ts`, with a new `planOpen`), the Plan screen and its map, choices, sources and words, `travel.ts`, `files.ts`, the map caption, and `scripts/build-weather-points.mjs`.

**Data:** each region's `areas.json`, `darkness-grid.bin`, `darkness.json`, travel files and `provenance.json`, plus `src/content/weather-points.json`. The largest travel file grew from 320 KB to 353 KB.

**Review sheets:** [hyderabad-areas.md](../reviews/hyderabad-areas.md) and [bengaluru-areas.md](../reviews/bengaluru-areas.md).

## Checks

| Check | Result |
| --- | --- |
| App tests (Vitest) | 828 passed in 21 files, 21 more than Phase 10. 19 are in the new `tests/open-plan.test.ts` |
| Pipeline tests (pytest) | 268 passed, 5 skipped. The skips are the hand checks, as before |
| Type check | 500 files, no errors or warnings |
| Finished site | Built. "No unpublished destination, and none of 12 leads, is in the finished site", across 142 files |
| Browser, phone and desktop sizes | Hyderabad and Bengaluru: area cards, lettered squares on the map, a spot by tap and by typing, a spot too far away, two-wheeler trips |
| iPhone simulator | Built and installed |

## What needs you

- **Look over the dark-area sheets** ([Hyderabad](../reviews/hyderabad-areas.md), [Bengaluru](../reviews/bengaluru-areas.md)). Is each area farmland, villages or open country, rather than a reservoir, a quarry or forest the map doesn't mark? Is there a road anyone may use at night? The pipeline can leave out any area you mark.
- The earlier checks still stand: calls to the 12 Bengaluru leads, a second reviewer, the starting neighbourhoods and the trips by hand.

## Limits

- **An area is not checked.** The app says so on every card and in every trip plan. It cannot know whether anyone may stop there at night.
- **Restricted land the map doesn't mark** can't be avoided. Forest boundaries in OpenStreetMap are incomplete in places.
- **Areas are judged on clear-road times,** like everything else in the planner.
- **The atlas is from 2015.** Almost every area may be brighter now.
- **A spot's trip is known only to 15 minutes,** and its route isn't checked for night closures.
