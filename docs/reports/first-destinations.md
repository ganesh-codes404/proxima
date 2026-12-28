# Phase 9 report: first Bengaluru destinations

28 December 2026. Built on the `planner` branch, committed locally. Nothing is deployed.

**No destination is published yet.** Publishing needs calls or visits and a second reviewer (see [place-checks.md](../place-checks.md)). This phase built everything around them. When the first place is checked and reviewed, four commands make it plannable from every starting neighbourhood. The roadmap's "done when" is not met: the planner cannot recommend a checked destination until one exists.

## What was built

**From a checked place to a published one**

- **[bengaluru.ts](../../src/content/destinations/bengaluru.ts)**, Bengaluru's record file, is empty and ready for the first draft. It keeps the lead's id, so the review sheet and the pipeline's data match.
- **`npm run published-places`** writes `pipeline/regions/published.json`, listing where each published destination is, for the pipeline. Drafts are never listed.
- **`npm run place-status`** lists every destination with what it still needs. For a draft, that is whatever publishing would ask:
  - confirmed night access;
  - a re-check date within six months;
  - a second review;
  - an open view of the sky.

  For a published place, it checks the weather list, the pipeline list, and the region's darkness, horizon and trips.
- **Tests** fail if the pipeline's list is out of date. They also fail if the region's data holds anything for a place that is not published, or lacks darkness, a horizon or a trip from every starting neighbourhood for one that is.

**The pipeline, for published destinations only**

- **The travel, darkness and horizon steps** now cover the published list. Before, they had a fixed empty list.
- **A new `destinations` step** refreshes only those, in seconds, without rebuilding the reachable areas or the overlay.
- **Each trip,** from every starting neighbourhood, by car and by two-wheeler, gives:
  - minutes and kilometres on clear roads;
  - kilometres inside the built-up city, where the rush-hour allowance applies;
  - warnings in plain words: tracks, unpaved roads, and roads the map marks private or permit-only, beyond the first 3 km;
  - the night closures it meets;
  - the route, simplified for drawing.

**The darkness comparison**

- **A `skycheck` step** reads Globe at Night's observations in the map area.
- **`npm run darkness-check`** sets them against the planner's own model. It does the same for any visit that records the Milky Way.
- The results are written up in [darkness-comparison.md](darkness-comparison.md).

## The trial

To test the trips on real roads before anything is published, the ten leads with map positions stood in for published places. The output went to a scratch folder and was not committed.

- 2,080 trips (104 starting points, 10 places, 2 ways of travelling) took 22 seconds.
- Times matched the earlier matrix times: middle difference 0 minutes, middle half within a minute.
- All 24 travel files passed the app's own check (`travelProblems`), and the routes decoded end to end.
- Ten places would add about 70 KB to each group's file, now about 135 KB.

The trial found three problems, now fixed:

1. **Valhalla refuses to read back paths over 200 km.** Long trips are now read in pieces under 190 km.
2. **Trips from starting points inside gated layouts were warned of "a road the map marks private".** The warning was about their own street. Warnings now skip the first 3 km.
3. **A closed slip road with no name appeared as "motorway_link".** Unnamed roads are now described in words, and a slip road closed at the same hours as a named road on the trip is folded into it.

What the map data showed for some leads (none of it confirmed):

- the trip to Galibore ends with 7.5 km of track, which explains its 5-hour time;
- every trip to the Nandi Hills stay uses a road the map marks private;
- the NICE Expressway's night closure to two-wheelers, 10 pm to 5 am, lies on three trips.

## How it was checked

| Check | Result |
| --- | --- |
| App tests (`npm test`) | 804 passed in 20 files, 13 of them new in `tests/published.test.ts` |
| Pipeline tests (`npm run pipeline-test`) | 190 passed and 1 skipped, 22 of them new in `pipeline/tests/test_destinations.py` |
| Type checks (`npm run check`) | 493 files, 0 errors, 0 warnings |
| Build and leak check (`npm run build`) | Passed. No unpublished destination, and none of 12 leads, is in the finished site. No research data is in it |
| `npm run place-status` | Lists Hyderabad's nine drafts, each needing a second review and a confirmed open sky. Bengaluru has no destinations yet |
| Region data | Unchanged: nothing is published, so the `destinations` of the darkness, horizon and travel files stay empty |

## What waits for people

1. **Calls or visits to the twelve Bengaluru leads,** with the questions in [reviews/bengaluru.md](../reviews/bengaluru.md). Each checked lead becomes a draft in `bengaluru.ts`.
2. **A second reviewer** to read the evidence.
3. **Publishing,** with the steps in [place-checks.md](../place-checks.md), step 7.
4. **Visits that record the Milky Way,** for the comparison that matters most.

## Deviations

- **The "done when" is not met.** It needs checked places, which need people.
- **The comparison uses Globe at Night observers, not Cosmos visitors.** There are no visits yet. Visits are compared automatically once recorded.
- **The comparison suggests the model shows more stars than people see.** No rule was changed. The [comparison](darkness-comparison.md) explains why, and it needs your decision.
- **Way tags are now read with an id file,** because trips from every starting point can use more ways than one command line holds. The results are the same.

## Sources

- [Globe at Night maps and data](https://globeatnight.org/maps.php), CC BY 4.0.
- Valhalla's limit on reading back a path came from its own answer: "Path distance exceeds the max distance limit: 200000 meters".
