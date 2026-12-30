# Cosmos architecture

> **Status: approved 27 December 2026,** with all eleven decisions in section 12. Phase 1 is built: the region and destination records. Section 2 describes the code before this work began. The rest is being built phase by phase, as in [ROADMAP.md](ROADMAP.md).
>
> Companion documents: [CITY_INTELLIGENCE.md](CITY_INTELLIGENCE.md) (regions and geographical data), [PLANNING_ENGINE.md](PLANNING_ENGINE.md) (how destinations are ranked), [ROADMAP.md](ROADMAP.md) (phases).

## 1. In one paragraph

Keep the app Cosmos already is: static SvelteKit pages that do their calculations on the visitor's device, plus one small weather service. Add an **offline data pipeline**: Python code that a maintainer runs by hand a few times a year. It turns open geographical data into small, versioned files for each city's stargazing region: OpenStreetMap roads, a light-pollution atlas, satellite night lights and elevation. The files hold travel times from named starting neighbourhoods, darkness and horizon facts for each destination, and map overlays. A new **planning engine**, written in TypeScript, runs on the device. It combines those files with the astronomy Cosmos already calculates and with forecasts for each destination, then ranks destinations and says why. There is no database server, no routing server and no accounts. The person's location never leaves their device.

## 2. What exists today

### Parts

| Part | Where | What it does | Proposal |
| --- | --- | --- | --- |
| Screens | `src/routes` | Tonight, Places, Coming up, Learn, close-ups of the Moon, planets and the Orion Nebula | Keep. Places becomes part of a new Plan screen |
| Sky engine | `src/lib/sky`, astronomy-engine 2.1.19 | Positions, night times, meteor showers, eclipses. Runs on the device and is checked against NASA JPL | Keep as it is |
| Verdict rules | `src/lib/verdict` | Grades each hour by cloud, rain and haze, and rates events. Rules in [verdict.md](verdict.md) | Keep. The planner reuses them for each destination |
| Weather service | `worker/`, a Cloudflare Worker with one Durable Object | Fetches Open-Meteo forecasts for 0.1° squares, keeps them for 3 hours, stops at 8,000 calls a day | Keep. Extend it to answer for many destinations in one request |
| Phone weather | `src/lib/weather/on-phone.ts` | The iPhone app asks Open-Meteo itself, with the same rules | Keep, with the same extension |
| Places | `src/content/places.ts`, `src/lib/places` | Every fact needs a visit, phone call or official link. Drafts never reach the finished site. Checks expire after six months. A second person must review. Nine Hyderabad drafts, nothing published | Keep every rule. Generalise the record into a Destination |
| Map | `src/lib/map`, `src/lib/ui/PlaceMap.svelte` | MapLibre with OpenFreeMap tiles, Cosmos's own short layer list with no borders, one box inside India around Hyderabad, and the 2015 sky-glow image | Keep. Add a box per region, overlays as PMTiles (the first is on the dev map), travel-time zones and routes |
| Towns | `src/content/towns.json` (3,748 GeoNames towns), `src/content/cities.ts` (Hyderabad, Bengaluru) | Town search, nearest town chosen on the device | Keep for Tonight. The two cities become regions |
| Data scripts | `scripts/*.mjs` | Sky glow picture from the pipeline's 2025 sky glow, clear-night records, sky art, content | The geographical ones move into the pipeline |
| Research | `research/candidates-*.md` | Leads for Bengaluru and Hyderabad from official pages, with reasons for rejecting some | Seeded the Bengaluru leads, now in the region file and the [review sheet](reviews/bengaluru.md) |
| iPhone app | `ios/`, Capacitor 9.2 | The same build inside a native shell | Keep |
| Tests | `tests/`, 357 tests in 13 files | Astronomy against JPL, verdicts, weather, places rules, map borders, page structure | Keep, and add more for each phase |

### Rules already in force

From [decisions.md](decisions.md): pages are static and calculate on the device. There is no database: reviewed data lives in typed files, and Git keeps the history. Exact positions are used once on the device, then dropped. Weather requests use points rounded to about 10 km. Only places with verified night access are ever shown. The map never draws a national border.

## 3. What the revised vision needs that Cosmos lacks

- **Starting points inside a city.** Today every drive time is measured from one point in the middle of the city.
- **Travel times by road** from each starting point, in time bands, for each way of travelling, with areas reachable in a given time (isochrones).
- **A region larger than the city**, and a map that covers it. Today's map covers only an area around Hyderabad.
- **Darkness for each destination on each night,** allowing for moonlight. Today each place has one level from 2015.
- **Horizon facts:** what hills block, and in which direction.
- **A fuller destination record:** parking, facilities, horizon, reports from visitors.
- **A planning engine** that chooses the date, place and viewing hours, and writes a plan for the trip.
- **A Plan screen** with a choice of dates.
- **Weather for many destinations at once.**

## 4. Conflicts with the revised vision

| Today | Why it conflicts | Proposal |
| --- | --- | --- |
| A place belongs to one city (`cityId`) and has one drive time, "from the middle of the city, on empty roads" | The starting point should decide | A destination belongs to a region. Travel times are stored for each starting neighbourhood and way of travelling |
| Towns within 50 km of a city use its places (`homeCity` in `src/lib/places/near.ts`) | A distance cut-off acts like a city boundary | Inside a region, use the nearest starting neighbourhood. Keep the 50 km rule only for towns outside every region |
| [place-checks.md](place-checks.md) rejects places more than about 3 hours away | The brief adds "destination experience" for trips of 3 hours or more | Allow trips of 3 hours or more only to places with a confirmed overnight stay |
| The map shows one box around Hyderabad. Bengaluru is outside it | Bengaluru trips need their own map area | One box per region, each wholly inside India, with the same no-border rule and tests |
| Each place stores one sky-glow level, from the 2015 atlas | Darkness changes with the Moon, and many areas have brightened since 2014 | Work out darkness for each night from the atlas and the Moon. Flag areas that newer satellite data shows have brightened |
| "The Moon never lowers a verdict" (Tonight) | A trip to see the Milky Way is wasted under a bright Moon | Keep the rule on Tonight. The planner counts moonlight for dark-sky goals but not when the goal is the Moon itself. **Needs your approval** |
| Places started with Hyderabad (nine drafts) | The brief starts with Bengaluru | Move the Hyderabad drafts to the new record and keep them as drafts. Bengaluru goes first |
| Drive times were asked once, by hand, from the public OSRM demo | Not repeatable. No isochrones, one starting point, cars only | Run Valhalla ourselves, offline, from a script, recording where every number came from |
| "No database" | The brief proposes PostgreSQL with PostGIS | Keep destination records as reviewed files in Git. Do the spatial work in the pipeline. Section 5 gives the reasons and says when a database would become worth it |
| Drafts appear only on the developer's own computer | The brief wants unknown access to be clearly represented | Unverified places stay out of the finished app. Dark areas show on the darkness overlay as areas, never as stops. **Needs your approval** |
| No server ever sees where a person is | Live routing from any point would need a server that sees each starting point | Calculate in advance from named starting neighbourhoods. The device picks the nearest one |
| Increment 4 (a planner and a second city) was proposed and never approved | This revision covers the same ground | This roadmap replaces Increment 4 |

## 5. The proposed stack, evaluated

| Layer | Brief proposes | Cosmos today | Recommendation | Why |
| --- | --- | --- | --- | --- |
| Frontend | React with Next.js | SvelteKit 3, Svelte 5, static pages | **Keep SvelteKit** | A rewrite would throw away working screens, the iPhone app and 357 tests, and give the planner nothing it needs. MapLibre does not depend on the framework |
| Mapping | MapLibre GL JS | MapLibre 6.22 | **Keep.** Add the `pmtiles` plugin for overlays | PMTiles keeps a whole set of map tiles in one static file, read in pieces. No tile server is needed |
| Backend | Python with FastAPI | One Cloudflare Worker, for weather | **No always-on backend for now.** Use Python offline, in the pipeline | Ranking a few dozen destinations is light work for a phone. Data calculated in advance removes the need for a server. Costs stay at zero, and starting points stay private |
| Database | PostgreSQL with PostGIS | Typed files in Git | **Reviewed destination files in Git.** Spatial work runs in the pipeline with GeoPandas and Shapely | A region holds tens to a few hundred destinations and a few dozen starting points, so nothing needs live spatial queries. Git's history is part of how a place is verified |
| Geographical processing | Rasterio and GeoPandas | A Node script that reads the atlas file byte by byte | **Adopt, in the pipeline** | These are the right tools for satellite grids, elevation and map shapes |
| Astronomy | Astronomy Engine or Skyfield | astronomy-engine, checked against JPL | **Keep astronomy-engine.** Skyfield is optional, for cross-checks in pipeline tests | It runs on the device and is already verified |
| Weather | Open-Meteo | Open-Meteo, through the Worker or from the phone | **Keep.** Ask for many destinations in one call | Free for non-commercial use, and one call can cover many coordinates |
| Routing | Valhalla or OSRM | The public OSRM demo, by hand | **Valhalla, run offline on this Mac in a container.** OSRM is a cross-check for car times only | One MIT-licensed tool gives isochrones, travel-time tables and several ways of travelling. It is not in Homebrew, so it runs in Colima with the Docker command-line tool. Both are free and open source |

**When a server becomes worth it.** Any one of these would justify one:

- Visitors sending reports from inside the app.
- Starting points anywhere, not only in covered neighbourhoods.
- Live traffic.
- So many destinations or regions that the files grow too large to send.

The smallest step would be new endpoints on the existing Worker, with Cloudflare's own storage. Only after that would FastAPI with PostGIS be worth the hosting cost and upkeep. The planning engine will be pure TypeScript functions, so it can move to a server unchanged.

**One project, built in parts.** One repository holds three parts: the app, the weather service and the offline pipeline. No microservices.

## 6. Proposed shape

```
 OFFLINE: run by hand, a few times a year             ONLINE
 ┌────────────────────────────────────────┐      ┌────────────────────────────────┐
 │ pipeline/  (Python, managed by uv)     │      │ Website and iPhone app         │
 │  OSM roads ──► Valhalla in a container │      │  SvelteKit pages               │
 │  2015 atlas, satellite lights ──►      │ ───► │  planning engine (TypeScript)  │
 │     Rasterio                           │ data │  sky engine (astronomy-engine) │
 │  elevation ──► horizon profiles        │ files│  region data and overlays      │
 │  leads ──► review sheets               │      │                                │
 └────────────────────────────────────────┘      └───────────────┬────────────────┘
                                                                 │ destination ids only
                                                        ┌────────▼────────┐
                                                        │ Weather Worker  │──► Open-Meteo
                                                        └─────────────────┘
```

### Data made for each region

Sizes were estimates. Phase 2 measured the travel files: 24 for Bengaluru, up to 248 KB each, 3.2 MB in all.

| File | Holds | Size | Rebuilt |
| --- | --- | --- | --- |
| `region.json` | Name, reference point, map box, default time bands, starting neighbourhoods, data versions | Under 50 KB | When starting points change |
| `travel/<group>.json`, one per group of starting points covering about 10 km | For each starting point in the group: areas reachable in 15-minute steps, by car and two-wheeler. Later, minutes and km to every published destination, with road warnings and route lines. Since Phase 11, the trip to the darkest area within each longest trip, with its route. Times to leads stay in `research/generated/`, never in the app's files | Up to 248 KB each in Phase 2, measured; up to 353 KB with routes and the areas | Every few months, from fresh map data |
| `darkness.json` | For each destination and lead: town light from the 2025 sky glow and from the second model, Hotham's rule, its level, and how much satellite light grew since 2014 (already counted in the town light) | Under 100 KB | Yearly |
| `darkness-grid.bin` | Phase 11. The 2025 sky glow's town light for every cell of the map box, the second model's as a one-byte ratio to it, coded in 16 bits to within 0.013%, then for each square of 6 by 6 cells the change in satellite lights since 2014. `darkness.json` describes its layout | About 700 KB, measured | Yearly |
| `areas.json` | Phase 11. The darkest areas the travel files point to: middle, the road trips end on, the nearest town or village, darkness and change, and restricted land the map marks within 4 km. Never a place to stop | 30 to 38 KB, measured | With the travel files |
| `horizon.json` | For each destination: the height of the horizon in every direction, with Copernicus's notice and disclaimer. Leads' profiles stay in `research/generated/` | About 1.7 KB each, measured | When destinations are added |
| `darkness.pmtiles` | The darkness overlay, as map tiles | 274 KB for Bengaluru, at zooms 4 to 8 | Yearly |
| `provenance.json` | For every layer: source, version or date, licence, the command that made it, a checksum | Small | Every build |
| `src/content/destinations/<region>.ts` | Reviewed destination records, written by people, not generated | Small | When a place is checked |

## 7. Proposed folders

```
pipeline/                       Python, offline only (pyproject.toml, uv.lock)
  regions/<region>.toml         Region settings: reference point, extracts and box, rules for starting points, leads
  cosmos_pipeline/              osm.py, travel.py, darkness.py, terrain.py, screen.py, areas.py, candidates.py, review.py, provenance.py
  tests/                        pytest, with tiny fixtures
src/content/regions/bengaluru/  Generated data, committed, with provenance
src/content/destinations/       Reviewed destination records (replaces places.ts)
src/lib/regions/                Loads region data. Finds the nearest starting point on the device
src/lib/planner/                The engine: darkness, weather, access, horizon, score, window, itinerary, words
src/routes/discover/            The Discover screen (at /plan until the redesign of 29 December 2026)
worker/                         Weather, extended to lists of destinations
```

Large downloads stay outside the project, in a folder Git ignores, with checksums recorded. These include the map extracts, elevation tiles and satellite files. Each region's routing tiles have their own folder there.

## 8. A request, from start to finish

1. A person opens Plan, chooses "This weekend", and chooses "Starting from Whitefield", or taps "Use my location". The device then picks the nearest starting neighbourhood and drops the exact position.
2. The app loads `region.json` and the one travel file for that starting point's group.
3. The engine keeps published destinations within the chosen travel time and way of travelling. It keeps a reason for each one it leaves out.
4. The app asks for weather for those destinations, by id through the Worker, or by their coordinates from the iPhone app.
5. For each night and each destination, the engine works out darkness hour by hour from the astronomy, the 2025 sky glow and the Moon. It adds the forecast, the horizon and any event, and finds the best viewing hours.
6. It scores and ranks destinations in three groups and writes reasons, limits and a trip plan. [PLANNING_ENGINE.md](PLANNING_ENGINE.md) has the details.
7. Whatever the checked places, the engine also plans the darkest areas within the chosen trip, from the travel file and `areas.json`, and the person's own spot if they chose one. These are listed after the checked places, never mixed with them, and each says that nobody has checked it (Phase 11).
8. The map shows the starting point, travel-time zones, the darkness overlay, destinations, lettered area squares, the person's spot and the chosen route.

## 9. Privacy

- The exact position is used once, on the device, to choose the nearest starting neighbourhood, then dropped, as with towns today.
- Travel files are fetched by group, and each group covers about 10 km. The host learns no more than today's rounded weather requests reveal. The alternative is to bundle every group with the app.
- Weather requests name destinations and dark areas, never the person's position. The app asks for every published destination and every area in the region, never only those in reach, so the list says nothing about where the person starts (built in Phases 7 and 11).
- A spot the person chooses stays on the device, in the address after the # sign and in the browser's storage. Its weather is asked for by its 10 km square, as Tonight asks for a town's (built in Phase 11).
- No accounts and no stored history. The chosen starting point is remembered on the device only, as its id (built in Phase 8).
- The other choices travel in the address after the # sign, which browsers never send to a server (built in Phase 8).
- "Check live traffic" sends Google Maps or Apple Maps the destination only, never the starting point (built in Phase 8). For an area it sends the road the trip ends on, and for a spot the spot.

## 10. Running costs

- **Today:** none. Nothing is deployed.
- **Proposed:** still nothing recurring at this scale. Pages are static files. The Worker fits Cloudflare's free plan. Open-Meteo's free tier allows 10,000 calls a day, and each destination in a multi-location call counts towards that. The pipeline runs on this Mac.
- **Limits to watch:** 25 MiB per static file, and 20,000 files per Worker version on the free plan. If overlays outgrow static files, Cloudflare R2 has a free tier.

## 11. Kept, changed and new

- **Kept as they are:** sky engine, verdict rules, Tonight, Coming up, Learn, close-ups, iPhone app, weather caching, the place-verification rules and the map's no-border style.
- **Changed:** `Place` becomes `Destination`, and its drive time becomes a lookup by starting point. The map gets one box per region. Sky-glow scripts move into the pipeline. The Worker accepts lists of destinations. Places becomes part of Plan.
- **New:** the offline pipeline, region data files, the planning engine, the Plan screen and destination weather.

## 12. Decisions for you

| | Decision | Recommendation |
| --- | --- | --- |
| D1 | Keep SvelteKit rather than rewrite in React and Next.js | Keep |
| D2 | No always-on backend or database for now. Python runs offline only | Agree |
| D3 | Run Valhalla on this Mac in a container. This means installing Colima and the Docker command-line tool, both free | Agree |
| D4 | Starting points are named OpenStreetMap neighbourhoods about 3 km apart. The alternatives are a plain grid, or live routing from any point through a server | Named neighbourhoods |
| D5 | Bengaluru first. The Hyderabad drafts stay as drafts | Agree |
| D6 | The planner counts moonlight for dark-sky goals. Tonight's rule stays as it is | Agree |
| D7 | Unverified places stay out of the finished app. Dark areas show only on the overlay. *Changed 29 December 2026: the Plan screen may suggest the darkest areas within reach, as areas, never as places to stop ([decisions.md](decisions.md), Phase 11). Narrowed 30 December 2026: Planner search may find a map place that only shares a hidden place's name, never the hidden place itself ([decisions.md](decisions.md))* | Agree |
| D8 | Four time bands, three groups: quick escape (up to 45 min), worth the drive (45 min to 3 h), destination experience (3 h or more, overnight stay required) | Agree, or say how you want the bands grouped |
| D9 | The 2015 atlas is licensed for non-commercial use only, so Cosmos stays non-commercial while it uses it. The 2025 sky glow is made from it, so the same holds. The protected-areas database (WDPA) is not used, because of its terms | Agree |
| D10 | Travel times: show clear-road times with a rush-hour allowance for the part inside the city, worked out from TomTom's published Bengaluru figures and labelled as an estimate. Alternatively show clear-road times only. Always link to live traffic in the person's own maps app | Allowance, labelled |
| D11 | Satellite files from NASA need a free NASA Earthdata account, opened by you | Your choice. Without it, Cosmos cannot flag areas that have brightened since 2014 |

## Sources checked on 27 December 2026

- Valhalla [isochrone API](https://valhalla.github.io/valhalla/api/isochrone/api-reference), [matrix API](https://valhalla.github.io/valhalla/api/matrix/api-reference), [historical traffic](https://valhalla.github.io/valhalla/mjolnir/historical_traffic), [container images](https://www.github.com/orgs/valhalla/packages/container/package/valhalla)
- [Geofabrik India extracts](https://download.geofabrik.de/asia/india.html)
- [PMTiles with MapLibre](https://docs.protomaps.com/pmtiles/maplibre)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits), [static asset limits](https://developers.cloudflare.com/changelog/2025-09-02-increased-static-asset-limits/)
- [Open-Meteo documentation](https://open-meteo.com/en/docs), [multiple locations](https://openmeteo.substack.com/p/weather-data-for-multiple-locations)
- [openrouteservice plans](https://openrouteservice.org/plans/), a hosted alternative that was considered but not chosen
- Homebrew, read on this Mac: OSRM 26.11.0, GDAL 3.13.4, osmium-tool 1.19.1, tippecanoe 2.79.0, pmtiles 1.31.2, uv 0.14.0, Colima 0.10.3, Docker CLI 29.10.2. Valhalla is not packaged
