# Roadmap: a stargazing planner that starts from where you live

> **Status: approved 27 December 2026. Phases 0 and 1 are done. Phase 2 is built and waits for two checks by you: the starting neighbourhoods and the trips by hand. Phase 3 is built, with the change since 2014 worked out from NASA's files. Phase 4 is built. Phase 5 is built: the sheet is ready for calls. Phase 6 is built: the planner, with no screen yet. Phase 7 is built: weather for destinations. Phase 8 is built: the Plan screen, which can plan no real place until Phase 9 publishes some. Phase 9's tools are built and its darkness comparison is written up; publishing waits for your calls and a second review. Phase 10 is built: Hyderabad has a Plan screen from the same pipeline, and both cities find their extent with the Global Human Settlement Layer. Phase 11 is built: there is always a plan, to the darkest areas within reach or to a spot the person chooses, even before any place is checked.** Each phase ends with something that can be tested on its own and is committed locally. The next phase starts only after your approval, as with earlier increments. This roadmap replaces the unapproved Increment 4. Nothing is deployed or launched.

The goal: a person opens Cosmos, chooses when they want to go stargazing, and Cosmos finds the best realistic destinations reachable from where they live, even well outside their city.

## Overview

| Phase | Delivers | Can be tested by | Needs from you |
| --- | --- | --- | --- |
| 0 | Agreement on this proposal | Your decisions D1 to D11 | Decisions |
| 1 | Region and destination records, with checks | Unit tests. No change on screen | None |
| 2 | Offline pipeline and travel times for Bengaluru | Pipeline tests, plus a hand check of 10 to 20 trips | Approve installing tools. Check trips in a maps app |
| 3 | Darkness layer and overlay | Raster tests, plus the overlay on the dev map | NASA Earthdata account (D11) |
| 4 | Terrain and horizon profiles | Tests on made-up hills | None |
| 5 | Leads and review sheets for Bengaluru | Tests that leads never reach the app | None |
| 6 | Planning engine | Property and scenario tests, with made-up destinations | None |
| 7 | Weather for many destinations | Worker and phone tests | None |
| 8 | Plan screen | Browser, iPhone simulator, accessibility checks | Look and feedback |
| 9 | First Bengaluru destinations published | The app recommends real, checked places | Calls or visits, and a second reviewer |
| 10 | Hyderabad as the second region | Adding it changes no code | Decide when |
| 11 | Always a plan: the darkest areas within reach, and your own spot | Pipeline and app tests, browser and simulator | Look over the dark-area sheets |

Order: 1 first. Then 2, 3 and 4 in any order. 6 can start after 1, using made-up data. 5 needs 2 to 4. Then 7 and 8. 9 follows the human checks, which can start now. 10 comes any time after 8. 11 was added on 29 December 2026, after 10.

## Phase 0: agree the proposal (done, 27 December 2026)

Read [ARCHITECTURE.md](ARCHITECTURE.md), [CITY_INTELLIGENCE.md](CITY_INTELLIGENCE.md) and [PLANNING_ENGINE.md](PLANNING_ENGINE.md). Decide D1 to D11 in section 12 of ARCHITECTURE.md.

**Done when** the decisions are recorded in [decisions.md](decisions.md).

## Phase 1: region and destination records (done, 27 December 2026)

**Builds:**

- `Region`, `Origin`, `Zone` and `Destination` types, and `src/content/destinations/`.
- The nine Hyderabad drafts move to the new record, still as drafts.
- Bengaluru's region settings, with its reference point only.
- `check-build.mjs` refuses candidates and drafts in the finished site.
- The map-box test is extended to every region.

**Does not:** change any screen, or add generated data.

**Done when:**

- the type checks pass, and every existing test passes;
- new tests reject a destination without a confirmed access fact, a candidate in the build, a region box that crosses outside India, and a calculated field with no source.

## Phase 2: offline pipeline and travel times (built, 27 December 2026; report in [reports/bengaluru-travel.md](reports/bengaluru-travel.md))

**Builds:**

- `pipeline/`: Python, managed by uv, with Valhalla running in Colima.
- Download of Geofabrik's Southern Zone extract, cached with a checksum.
- Bengaluru's starting neighbourhoods taken from OpenStreetMap and reviewed by you.
- Travel-time tables, by car and by two-wheeler, from every starting point to the Bengaluru leads in `research/candidates-bengaluru.md`.
- Reachable areas in 15-minute steps.
- `provenance.json`.

**Tools to install** (approval asked at the time): uv, Colima, the Docker command-line tool, osmium-tool and pmtiles, all free and open source.

**Done when:**

- pytest passes, with tests that check each 45-minute area fits inside the 90-minute area, that travel times agree with route lengths, that every file has provenance, and that starting points are at least 3 km apart;
- the hand check of 10 to 20 trips falls within the agreed difference;
- a short report compares two-wheeler options and lists the night closures found in the map data.

## Phase 3: darkness (built, 27 December 2026; report in [reports/bengaluru-darkness.md](reports/bengaluru-darkness.md))

**Builds:**

- The atlas reading moves into the pipeline, using Rasterio.
- The change in satellite light since 2014, for each destination and lead.
- `darkness.json`.
- A PMTiles overlay for the region, shown on the dev map with its data year.

**Done when:**

- tests read known cells correctly and put the band edges in the right place;
- the overlay's tiles cover the map box;
- the caption shows the data year;
- no Bortle class appears anywhere.

## Phase 4: terrain and horizon (built, 28 December 2026; report in [reports/bengaluru-horizon.md](reports/bengaluru-horizon.md))

**Builds:**

- Copernicus elevation tiles for the region, with the attribution notice.
- A horizon profile for each destination and lead.
- `horizon.json`.

**Done when** tests on made-up land give the known answers, for a cone-shaped hill and for flat ground, and profiles exist for every lead.

## Phase 5: leads and review sheets (built, 28 December 2026; report in [reports/bengaluru-leads.md](reports/bengaluru-leads.md))

**Builds:**

- Leads from official stays, astronomy clubs and OpenStreetMap tags.
- A protected-area screen using OpenStreetMap.
- A review sheet for each lead in `docs/reviews/bengaluru.md`, filled in with travel times, darkness, horizon and the questions from [place-checks.md](place-checks.md).

**Done when:**

- tests show that leads never reach the app, and that a lead inside a protected area is flagged;
- the sheet is ready for calls.

## Phase 6: planning engine (built, 28 December 2026; report in [reports/planner-engine.md](reports/planner-engine.md))

**Builds:** `src/lib/planner/`, as described in [PLANNING_ENGINE.md](PLANNING_ENGINE.md): darkness, weather, travel, horizon, events, exclusions, ranking with ranges, the viewing window, the itinerary and the words.

**Done when** every property and scenario test in section 14 of PLANNING_ENGINE.md passes, using made-up destinations only.

## Phase 7: weather for destinations (built, 28 December 2026; report in [reports/destination-weather.md](reports/destination-weather.md))

**Builds:**

- The Worker answers for a list of destination ids, using one Open-Meteo call for many coordinates, with caching and the daily limit.
- The iPhone app does the same directly.

**Done when:**

- tests cover splitting long lists, the call count, stale answers and limits;
- no request carries the person's position.

## Phase 8: Plan screen (built, 28 December 2026; report in [reports/plan-screen.md](reports/plan-screen.md))

**Builds:** `src/routes/plan/`, with:

- a choice of dates;
- a choice of starting neighbourhood, or "Use my location", worked out on the device;
- way of travelling and longest trip;
- the three categories, and "Why not…?";
- the map: starting point, zones, overlay, destinations and the chosen route;
- a page for each destination, with its trip plan;
- "Check live traffic".

Places joins Plan. Only published destinations appear, and drafts appear only in dev, clearly marked.

**Done when:**

- browser checks pass at 320, 390, 768 and 1280 pixels wide;
- the iPhone simulator shows it working;
- a screen reader and keyboard can use it;
- no technical term appears outside "Details".

## Phase 9: first Bengaluru destinations (tools built, 28 December 2026; waiting for calls and a second review. Report in [reports/first-destinations.md](reports/first-destinations.md), comparison in [reports/darkness-comparison.md](reports/darkness-comparison.md))

**Needs people:**

- calls or visits, following [place-checks.md](place-checks.md);
- a second reviewer.

**Builds:**

- published records;
- a comparison of the darkness model with what visitors saw.

**Done when** the planner recommends at least one checked destination in each category the region can support, and the comparison is written up.

## Phase 10: Hyderabad (built, 29 December 2026; report in [reports/hyderabad-region.md](reports/hyderabad-region.md))

**Builds:**

- Hyderabad's region settings and a pipeline run.
- Its drafts are re-checked, because their checks from December 2026 will have expired.

**Done when** Hyderabad works with no change to the app's code. That is the test that the design works for any city.

## Phase 11: always a plan (built, 29 December 2026; report in [reports/always-a-plan.md](reports/always-a-plan.md))

Added after Phase 10, because the Plan screen had nothing to suggest until someone checked a place. Approved 29 December 2026; it changes the second half of decision D7.

**Builds:**

- For every starting point, way of travelling and longest trip under 3 hours, the darkest area within reach, worked out offline and kept away from land the map marks as restricted.
- A darkness grid over the map area, so the app can judge any point, with the change since 2014 for each square.
- The Plan screen always shows the best night for those areas, labelled as areas nobody has checked, after any checked places.
- A spot the person chooses on the map or types in, kept on the device and labelled as not checked by Cosmos.

**Done when** every starting point gets a plan in both cities with no checked place, no area or spot is ever presented as a checked place, and no unchecked named place appears.

## Later, not planned yet

- Reports sent from inside the app. This would need a small server.
- Public transport, once an official bus timetable feed exists.
- Traffic that changes through the day.
- Our own sky-glow model, built from newer satellite data.
- Readings from a sky-quality meter at destinations.
- Regions for more cities.

## Running alongside: checking places

The calls for Bengaluru can start now, from [research/candidates-bengaluru.md](../research/candidates-bengaluru.md). They do not wait for any phase. Each confirmed fact is useful as soon as Phase 1's record exists.
