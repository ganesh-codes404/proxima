# Phase 6 report: the planning engine

28 December 2026. Built on the `planner` branch, committed locally. No screen uses it yet.

## What was built

`src/lib/planner/` turns a request into ranked suggestions, with an explanation for each. The request gives a starting neighbourhood, a way of travelling, dates, the longest trip and a goal. Each suggestion comes with its reasons, its limitations and a trip plan. The planner is pure TypeScript: it has no network access, no clock of its own and no randomness. The same request and the same data give byte-identical output.

| Module | Does |
| --- | --- |
| `rules.ts` | Every judgement number, in one `PLAN_RULES` object |
| `request.ts` | Checks the request and refuses one that cannot be planned, saying why in plain words |
| `candidates.ts` | Applies the publishing rules, the trip limit and the overnight-stay rules to each place |
| `darkness.ts` | Krisciunas and Schaefer's moonlight, Crumey's faintest star, the star counts and the darkness factor |
| `weather.ts` | Tonight's hour grades, the weather factor and the typical share when no forecast reaches |
| `access.ts` | Opening hours, closed months, the travel factor, the rush-hour allowance and road closures |
| `horizon.ts` | How much sky the land leaves open, and whether a target is clear of it |
| `events.ts` | Meteor showers and eclipses of the Moon that can be planned for, with stable ids |
| `score.ts` | Weights, the range, the groups and the ranking order |
| `window.ts` | The night's hours and the best stretch of them |
| `itinerary.ts`, `words.ts` | The trip plan and everything the planner says |
| `plan.ts` | Puts it together |

Other changes:

- `scripts/build-star-counts.mjs` writes `src/content/star-counts.json` from d3-celestial's `stars.8.json`.
- `gradeHour()` is exported from the verdict, so the planner grades hours exactly as Tonight does. The verdict's behaviour is unchanged.
- A new destination fact, `afterDarkWarning`, hides a place where a confirmed source warns against being there after dark.
- A bug in finding meteor shower dates is fixed (below).

## How it was checked

| Check | Result |
| --- | --- |
| App tests (`npm test`) | 735 passed in 17 files, 322 of them new: 35 for the models, 285 for the planner, one for the shower bug and one for the after-dark warning |
| Type checks (`npm run check`) | 463 files, 0 errors, 0 warnings |
| Build and leak check (`npm run build`) | Passed. No unpublished destination, and none of 12 leads, is in the finished site |
| Pipeline tests | 168 passed, 1 skipped (the trip hand check, as before) |
| Speed | 20 places over 14 nights in about 105 ms on this Mac |

The tests follow section 14 of [PLANNING_ENGINE.md](../PLANNING_ENGINE.md):

- **Models against published numbers:**
  - the atlas's natural sky,
  - all 20 values in Krisciunas and Schaefer's table 2,
  - Crumey's worked example and his equations 54 and 55,
  - star counts that only rise as the limit gets fainter.
- **Properties,** over 60 invented worlds made from fixed seeds:
  - an excluded place never appears,
  - more cloud never raises a score, on any night,
  - a darker sky never lowers the darkness factor,
  - output is byte-identical whatever order the places come in,
  - ties break the same way,
  - nine kinds of unknown never put a place above an identical one with known facts.
- **Scenarios:**
  - new Moon against full Moon,
  - a cloudy weekend,
  - camps that close at 10 pm and before dark,
  - roads closed at 9 pm and at 11 pm,
  - weather beyond the forecast's reach,
  - the 2028 Geminids,
  - the eclipse of the Moon on 31 December 2028.
- **Explanations:**
  - every suggestion has a reason,
  - every unknown is a limitation,
  - no technical word appears outside "Details".

Every place in the tests is invented and named "(test)". The points sit in open country south-west of Bengaluru only so that the sky's timings are realistic.

## What the checks found

- **The darkness words in the proposal were too generous.** They called a sky "Excellent" after the Milky Way was lost. The words now follow the atlas levels (PLANNING_ENGINE.md, section 15).
- **The tests caught two ways more cloud could raise a score,** and both are fixed:
  - Cloud could move the window into darker hours. The weather factor now covers the whole usable night.
  - Cloud on the only good hour could switch the window to a longer mixed stretch. A short good stretch now falls back to mixed hours.
- **A shower about to peak could vanish from Coming Up.** `whenEarthReaches` searched a year-long window. Searching from 13 December 2027, it returned 14 December 2028 instead of the next day. It is fixed, and a test that failed before the fix now passes.
- **An existing guard caught the planner's list of technical words,** which named a scale Cosmos never uses. The word is gone, and the guard still keeps it out everywhere.

## Facts worth knowing

- **The Milky Way's centre is not up at night in December and January.** A "milky-way" plan in those months suggests nothing, and says so for each place.
- **A high, nearly full Moon makes the sky brighter than Crumey's formula covers.** On such nights darkness runs from 0, wherever the place is. The 2027 Geminids fall on such a night: a 98% Moon.
- **Bengaluru has no published destination yet,** so the planner has nothing real to suggest. Places reach it only after a call or visit and a second review.

## Open questions for you

1. **Should a longer window score higher?** A camp that closes at 10 pm and an all-night site can tie, because the proposal averages over the usable hours.
2. **Should the window stop at 1 am by default?** On a clear night it runs until dawn, and the plan warns about driving home late.
3. **How should trips to published places be timed?** This is still open from Phase 5: Valhalla's matrix shifts by up to 24 minutes. The planner reads clear-road minutes, kilometres inside the city, road warnings and closures for each trip.

## Next

Phase 7, weather for destinations, waits for your approval.
