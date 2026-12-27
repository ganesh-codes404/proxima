# Phase 7 report: weather for destinations

28 December 2026. Built on the `planner` branch, committed locally. Nothing is deployed.

## What was built

- **The weather service** has a second address, `/api/destination-weather?ids=…`. It answers for up to 100 published destinations at once, by id.
- **Ids are looked up in a list of published destinations.** `src/content/weather-points.json` holds each one's 10 km square, and an unknown id is never looked up. The list is made by `npm run weather-points`.
- **Many squares go in one Open-Meteo request,** up to 50 at a time.
- **Destinations share the store Tonight uses:** the same forecasts saved for three hours, the same daily count of calls and the same 12-hour limit for older forecasts. A destination in a town's square costs nothing extra.
- **The phone app does the same itself.** It uses the same code, the same squares and forecasts saved on the phone.
- **The planner gets its forecasts** from `regionForecasts()`. This always asks for every published destination in the region. Destinations with no forecast are kept with the reason, so a screen can explain.

## How Open-Meteo answers for several places

The documentation says that several places are given as comma-separated lists, and that the answer becomes "a list of structures". It does not say in what order. One real request for the Hyderabad and Bengaluru squares, saved as `tests/fixtures/open-meteo-many.json`, settled it:

- the answer is a list, in the order asked;
- every entry after the first carries `location_id`, its position;
- the coordinates come back moved to Open-Meteo's grid: 13.0 became 12.97.

So answers are matched by position and `location_id`, never by coordinates, and an answer out of order is refused. The documentation also does not say how a request for several places counts against the 10,000 calls a day. Cosmos counts every place in full, two calls each, as before.

## How it was checked

| Check | Result |
| --- | --- |
| App tests (`npm test`) | 761 passed in 18 files, 26 of them new |
| Type checks (`npm run check`, which includes the weather service) | 467 files, 0 errors, 0 warnings |
| Build and leak check (`npm run build`) | Passed. No unpublished destination, and none of 12 leads, is in the finished site |
| The weather service, run locally with `wrangler dev` | Unknown ids answered "unknown-place" with no call to Open-Meteo. An empty list and a pair of coordinates were refused. Failed answers are not cached |

The new tests, in `tests/destination-weather.test.ts`, cover what the roadmap asks:

- **Splitting long lists.**
  - 120 squares go out as three requests of 50, 50 and 20.
  - A square listed twice is asked for once.
  - The website splits 150 ids into requests of 100 and 50.
  - The website and the service agree on the longest list.
  - The service refuses 101 ids, coordinates and anything that is not an id.
- **The call count.**
  - Two calls are counted for every square, however the squares are grouped.
  - Saved forecasts cost nothing for three hours, and then only the stale squares are fetched.
  - Failed requests count too.
- **Stale answers.**
  - An older forecast keeps its true age while Open-Meteo is down, and is dropped after 12 hours.
  - In one request, a square with an older forecast keeps it, and a square without one says so.
  - A broken answer for one place fails only that place.
  - Haze can fail while cloud still stands.
- **Limits.**
  - With calls left for 30 squares out of 80, exactly 30 are fetched and 50 say the limit was reached.
  - At the limit nothing is fetched, older forecasts still show, and the next day starts again.
- **Never the person's position.**
  - The service looks up only listed destinations, by their own squares.
  - The website sends ids and nothing else.
  - The phone app asks Open-Meteo only for the destinations' squares.
  - The planner asks for every destination in the region, whatever the starting point.

Two more tests check that `weather-points.json` matches the published destinations and names no unpublished one. Another passes forecasts through to the planner: a destination without one gets "Weather not known yet".

## Choices made

- **Forecasts reach 9 days, as on Tonight, not the 16 the planning design assumed.** Destinations then share Tonight's saved forecasts. Open-Meteo counts requests for more than 14 days as extra calls. Later nights get the typical share of clear nights, labelled "typical, not a forecast".
- **50 squares a request and 100 destinations a request,** by judgement. One request to the service can use at most 200 of the 8,000 calls Cosmos allows itself each day.
- **When calls run short,** the squares it can afford are fetched in the order asked, and the rest show an older forecast or say the limit was reached.

## Still to come

- Bengaluru has no published destination yet, so the list is empty and nothing is asked in practice.
- Phase 8, the Plan screen, will call `regionForecasts()` and show the reasons for any missing forecast.
