# Planning engine

> **Status: built in Phase 6, 28 December 2026, in `src/lib/planner/`.** Approved as a proposal on 27 December 2026. Where the build differs from the proposal, or fills in what it left open, section 15 says so. Every number described as *by judgement* is a starting point. It lives in one `PLAN_RULES` object ([rules.ts](../src/lib/planner/rules.ts)), as the verdict rules do ([verdict.md](verdict.md)), and changes only together with its tests. No screen uses the planner yet.

## 1. Principles

- **Same inputs, same answer.** The inputs include the forecast that was used and the current time, so a result can be reproduced. Ties are broken by fixed rules.
- **Every number explains itself.** Each factor carries its value, how it is known (measured, modelled, forecast, typical or unknown), its source and a plain sentence.
- **Runs on the device.** The engine is pure TypeScript functions with no network access. Loading data is a separate step.
- **No language model** decides, ranks or calculates anything.
- **Missing data never helps.** An unknown factor is a range from worst to best, and ranking uses the worst case.
- **Physics where physics exists.** Darkness comes from published models of sky brightness and human vision. Only the weights that trade one factor against another are preferences. They are labelled and can be changed.

## 2. Inputs and outputs

```ts
type PlanRequest = {
	regionId: string;
	originId: string; // a starting neighbourhood
	mode: 'car' | 'two-wheeler';
	timeline: { from: string; to: string }; // evening dates, YYYY-MM-DD
	maxMinutes: number; // from the chosen time bands
	goal: 'any' | 'milky-way' | 'meteors' | 'moon-and-planets' | { eventId: string };
	overnight: 'yes' | 'no' | 'either';
	weights?: Partial<Weights>; // a preset, or adjusted by the person
	now: Date;
};

type Recommendation = {
	destinationId: string;
	category: 'quick-escape' | 'worth-the-drive' | 'destination-experience';
	night: string; // the evening's date
	window: { from: Date; until: Date }; // best viewing hours
	score: { low: number; high: number }; // 0 to 1
	factors: Factor[];
	reasons: string[]; // why it was chosen
	limitations: string[]; // what could make it worse, and what is unknown
	itinerary: Step[];
};

type Factor = {
	name: 'darkness' | 'weather' | 'travel' | 'horizon' | 'event';
	range: [low: number, high: number]; // equal when known
	known: 'measured' | 'modelled' | 'forecast' | 'typical' | 'unknown';
	source: string;
	sentence: string;
};

type Exclusion = { destinationId: string; night?: string; reason: string }; // shown under "Why not…?"
```

## 3. The ten steps

| Step | What happens | Module |
| --- | --- | --- |
| 1. Receive | The starting point, way of travelling, dates, longest trip, goal and weights | `planner/request.ts` |
| 2. Reachable area | Look up the travel file for this starting point. Its zones were calculated by the pipeline | `regions/travel.ts` |
| 3. Candidates | Published destinations with current checks and travel times within the limit | `planner/candidates.ts`, using today's repository rules |
| 4. Darkness | Each hour, from the 2025 sky glow, the Moon and twilight (section 4) | `planner/darkness.ts` |
| 5. Astronomy | Night times, the Moon, planets, events and target positions, from the sky engine | `sky/engine.ts`, `sky/events.ts` (existing) |
| 6. Weather | Hour grades for each destination's forecast, using today's verdict rules (section 5) | `planner/weather.ts`, reusing `verdict/verdict.ts` |
| 7. Access and safety | Travel time, road warnings, night closures, opening hours, confirmed notes (sections 6 and 9) | `planner/access.ts` |
| 8. Rank | Factors combined into a range, then ranked (section 10) | `planner/score.ts` |
| 9. Best date, place and hours | The best night and viewing hours for each destination, then the best overall | `planner/window.ts` |
| 10. Itinerary | A plan for the trip, written from fixed templates (section 12) | `planner/itinerary.ts`, `planner/words.ts` |

## 4. Darkness

Darkness is a calculation, worked out for each hour at the destination.

1. **Town light:** two models at the destination, in mcd/m², the two ends of the range: the 2025 sky glow, the 2015 atlas raised by the growth of satellite light since 2014, and Hotham's rule on the same 2025 light ([CITY_INTELLIGENCE.md](CITY_INTELLIGENCE.md), layer A). The brighter gives the low end. The middle estimate takes town light halfway between them on a log scale.
2. **Natural sky:** 0.174 mcd/m², which is 22.0 mag/arcsec², the atlas's own value.
3. **Moonlight:** Krisciunas and Schaefer (1991, PASP 103, 1033). The inputs are the Moon's phase and height and the height of the part of the sky being judged, all from astronomy-engine. The model also needs a value for how much the air dims light, and that choice is written down. The model's stated error is up to about 23%, and the range carries that error.
4. **Twilight:** only astronomical darkness counts. Today's night times already supply it.
5. **Faintest star visible:** add the three together and convert to mag/arcsec². Then use Crumey's (2014, MNRAS 442, 2600) approximation: limiting magnitude = 0.426 μ − 2.365 − 2.5 log F, where F is a "field factor" between about 1.4 and 2.4. The coefficients were read in a review article, so they are checked against Crumey's paper before coding. F is chosen once, written down, and checked against what visitors report.
6. **Stars visible:** count the stars brighter than that limit in the catalogue. d3-celestial's `stars.8.json` reaches magnitude 8.
7. **The darkness factor:** stars visible, divided by the stars the same place would show under a natural sky with no Moon. It runs from 0 to 1 and reads as "about a third of the stars a truly dark sky shows".

**Growth since 2014.** Both models already count it (since 30 December 2026), so the range does not widen for it again. Before, the low end of the range used the 2015 atlas scaled up by the rise. Satellites see little of the blue light of white LEDs, so where towns nearby have grown 1.5 times or more, the limitation says the sky may be brighter still.

**Goals.** For "moon-and-planets", darkness carries little weight and moonlight is not held against a destination. This keeps the spirit of Tonight's rule. For "milky-way" and "meteors", darkness carries the most weight.

**Words.** The thresholds are by judgement and tested.

| Darkness factor | Says |
| --- | --- |
| 0.6 or more | Excellent darkness |
| 0.3 to 0.6 | Good darkness |
| 0.1 to 0.3 | Some glow from towns |
| under 0.1 | Bright sky |

If moonlight halves the stars against a moonless sky, the plan adds "Moonlight may interfere". Details on demand show the faintest star, the brightness numbers and the sources.

## 5. Weather

- **Hour grades:** each destination's hourly forecast is graded good, mixed or poor with today's `RULES` and `judge()` logic: cloud, rain chance and haze.
- **The weather factor:** the share of the viewing window that is good. A mixed hour counts half, by judgement.
- **Forecast reach:** forecasts reach about 16 days, and haze about 5 (as today). Beyond that the factor is unknown, with a range of 0 to 1. The sentence then gives the usual share of clear nights for that month from the existing NASA POWER record, labelled "typical, not a forecast".
- **Forecast age:** if the forecast is older than 3 hours, its age is shown, as on Tonight.

## 6. Travel and access

- **Hard limit:** travel time over the person's limit excludes the destination.
- **Within the limit,** shorter is better. The factor falls in a straight line from 1 for no travel to 0.4 at the limit, by judgement, so a longer drive is never ruled out by distance alone.
- **Time from home:** clear-road time from the travel file, plus the rush-hour allowance if decision D10 is approved and the leaving time falls in a busy hour.
- **Unknowns lower the low end of the range:** road surface for the last stretch, and parking.
- **Overnight stays:** trips of 3 hours or more need a confirmed overnight stay. For a trip home after midnight, the plan adds "You would be driving home after 1 am" and suggests staying where a stay is confirmed.

## 7. Horizon

- **A particular target,** such as the Milky Way's centre, a shower's origin, an eclipse or a planet: the factor is the share of the window in which the target stands at least 5° above the calculated horizon in its direction. The 5° is by judgement.
- **No particular target:** the share of the sky above 15° that terrain leaves clear. On open ground that is nearly all of it. Visitors' notes about trees are added as text.
- **No profile yet:** unknown, with a range of 0 to 1.

## 8. Events

When the goal is an event, today's `rateEvent()` and `EVENT_RULES` are used, with two changes:

- the darkness factor replaces the assumption of a perfect sky, and
- the horizon replaces the assumption of a flat one.

A meteor shower's best hours then reflect the real sky at that place.

## 9. Hard exclusions

These are never ranked. Each keeps a reason, shown under "Why not…?".

| Rule | Applies to |
| --- | --- |
| Not `published`, check expired, or no second review (today's `problems()` rules) | The destination |
| Night access not confirmed, or closed that month or day | The destination, or that night |
| A confirmed safety note says not to visit after dark | The destination |
| Travel time over the person's limit, or no route found | The destination |
| 3 hours or more away without a confirmed overnight stay | The destination |
| The route uses a road closed at night at the planned time | That night and hour |
| The access hours leave no viewing window, for example a camp that ends at 10 pm before darkness | That night |
| No astronomical darkness that night | That night |
| Every hour of the window graded poor | That night, not the destination |
| The person asked for no overnight stays, and the place requires one | The destination |

Cosmos can only know about a road's safety from facts confirmed by visit, phone call or official page, and from what the map data says about the road. It never claims a route is safe.

## 10. Combining and ranking

**Weights** are preferences, by judgement, and people can change them.

| Preset | Darkness | Weather | Travel | Horizon |
| --- | --- | --- | --- | --- |
| Balanced (default) | 0.35 | 0.30 | 0.20 | 0.15 |
| Darkest skies | 0.50 | 0.25 | 0.10 | 0.15 |
| Shorter trip | 0.25 | 0.30 | 0.35 | 0.10 |

When the goal is an event, the event factor takes 0.25 and the others shrink in proportion.

**The range.**

```
low  = Σ weightᵢ × lowᵢ
high = Σ weightᵢ × highᵢ
```

**Order:**

1. the low end, so what we know for sure,
2. then the high end,
3. then the shorter trip,
4. then the destination id.

A destination with unknowns can never outrank an identical one whose facts are known and good.

**Dates.** Each destination gets its best night within the chosen dates. The top choice in each category is the best pairing of destination and night.

**Categories, decision D8.**

| Category | Travel time |
| --- | --- |
| Quick escape | Up to 45 minutes |
| Worth the drive | 45 minutes to 3 hours |
| Destination experience | 3 hours or more, with a confirmed overnight stay |

Each category shows its top one to three destinations. "Why not…?" lists the rest with their reasons.

## 11. Viewing window

The window is the longest run of hours that are:

- astronomically dark,
- graded good (or mixed, if no hour is good),
- inside the place's access hours, and
- with the target, if there is one, above the horizon.

It must be at least one hour long, by judgement. If the window starts after 1 am, the plan says so, as Tonight's verdict does today.

## 12. Itinerary

A fixed template, filled with calculated times.

1. **Leave** the starting neighbourhood by the start of the window, minus travel time, minus 30 minutes. Eyes take about 20 to 30 minutes to adjust to the dark.
2. **Arrive** and set up. Show the road warnings for the last stretch, and parking if confirmed.
3. **Look at** what is up in the window, from today's `whatToSee()`, plus the goal or event.
4. **Head back** by the end of the window, or stay the night where a stay is confirmed.
5. **Home** around the end time plus travel time.
6. **Before you go:**
   - the place's confirmed notes,
   - each "Not confirmed" fact, with "Call ahead to ask",
   - the general things to carry,
   - a "Check live traffic" link to the person's own maps app.

Times are rounded to 5 minutes, because the inputs are not more precise than that.

## 13. Words

Consumer phrases, each tied to a factor:

- Excellent darkness
- Good visibility
- Moonlight may interfere
- Clouds could affect viewing
- Easy to reach
- Longer journey, but darker skies
- Weather not known yet
- Parking not confirmed
- Towns nearby have grown fast since 2014: counted, but the sky may be brighter still

Technical terms, such as limiting magnitude, mag/arcsec² and aerosol optical depth, appear only under "Details".

## 14. Tests

- **Models against published numbers:**
  - the atlas's natural sky value,
  - worked examples from Krisciunas and Schaefer,
  - Crumey's formula, checked against the paper,
  - star counts that only rise as the limit gets fainter.
- **Properties that must always hold:**
  - an unknown factor never ranks a destination above an identical one with known, good facts,
  - an excluded destination never appears,
  - more cloud never raises a score,
  - a darker sky never lowers the darkness factor,
  - the same request gives byte-identical output,
  - ties always break the same way.
- **Scenarios** with made-up test destinations, named as such in the tests, never real places. Examples: a full Moon against a new Moon, a cloudy weekend, a camp that closes at 10 pm, a road closed at night, and a destination beyond the forecast's reach.
- **Explanations:**
  - every recommendation has at least one reason,
  - every unknown factor appears as a limitation,
  - no technical term appears outside "Details".

## 15. As built

### Models, checked against the papers on 28 December 2026

- **Krisciunas and Schaefer.** The code follows their equations 1 to 3, 15 and 19 to 21. Below 10° from the Moon, their aureole term replaces the large-particle term, and the Rayleigh term stays. All 20 values in their table 2 come out within 1%, or half a nanolambert where the table rounds to whole numbers ([darkness.test.ts](../tests/darkness.test.ts)). In table 2, a sky point 5° from the Moon lies between the Moon and the zenith.
- **How much the air dims light: the night's own k** (since 29 December 2026). k = 0.127 + 1.086 × the night's aerosol optical depth, from the forecast or the typical haze for the month (see Haze below). Before, a fixed k = 0.30 was used, still the value when no haze is given. This is their own example for a dark-sky site. Their table uses 0.172, from Mauna Kea at 2,800 m, which is far clearer air than the low, often hazy country around Indian cities. The ±23% error is applied both ways. Within 7° of full Moon, the low end also allows their opposition effect, up to 35% brighter.
- **Haze dims the stars themselves** (approved 29 December 2026, [report](reports/darkness-haze.md)). For a night, the faintest star loses k magnitudes overhead, against "a truly dark sky" that is a natural sky in clean air (haze 0.05), so a share never passes 10 in 10. The haze is the forecast's for the hour, about 7 days ahead; beyond it, the typical haze for the place and month from NASA's VIIRS Deep Blue maps, 2012 to 2025 (`src/content/states/typical-haze.json`); outside India, 0.16. On a hilltop, the haze part shrinks by e^(−height above the ground around / 1.5 km). A place's own darkness, "on a moonless night", is given without haze, so the darkness words still describe the place.
- **Nearby lights where people start.** Only for the starting point, in town: 0, 0.3, 1.0 and 1.4 magnitudes more at town-light levels 1 to 4 and above, the shortfall Globe at Night observers in clean air report after haze. Not used for the dark places people travel to.
- **The sky is judged overhead,** where the 2025 sky glow measures town light. Moonlight closer than 5° to that point is taken as 5° away, where their aureole formula still holds.
- **Crumey.** The code uses his equation 53, the formula his equations 54 and 55 approximate: F(6.505×10⁻⁴ B^¼ − 8.461×10⁻⁴ B^½)² lux, with zero magnitude at 2.54×10⁻⁶ lux. The proposal's 0.426 μ − 2.365 is his equation 55, valid from 21 to 25 magnitudes per square arcsecond. Moonlit skies are brighter than that range. The tests reproduce his worked example (6.93 − 2.5 log F), and agree with equations 54 and 55 to within their stated errors.
- **F = 2,** his "notional value". It gives a faintest star of 6.24 under a natural sky.
- **Skies brighter than 18.9 magnitudes per square arcsecond are past the model,** because eyes stop working in the way his formula assumes. A high, nearly full Moon causes this, and so does city glow. There, the low end of the darkness range is 0, and the high end is the value at 18.9.
- **Star counts** come from a new table, [star-counts.json](../src/content/star-counts.json), built by `npm run star-counts` from d3-celestial's `stars.8.json`: 41,411 stars. Hipparcos is complete to about magnitude 7.3, and the planner never needs fainter than 6.6. The table agrees with the app's catalogues: 632 stars at magnitude 4.2 and 8,874 at 6.5.

### The darkness words were too generous

With these models, the proposal's thresholds called a sky "Excellent" after the Milky Way was lost (atlas level 3). The words now sit where the atlas authors' levels end, for a sky with no Moon:

| Darkness factor, low end, no Moon | Says | Atlas level |
| --- | --- | --- |
| 0.817 or more | Excellent darkness | 1 and 2 |
| 0.472 to 0.817 | Good darkness | 3 |
| 0.287 to 0.472 | Some glow from towns | 4 |
| under 0.287 | Bright sky | 5, past the model |

The words describe the place, so they leave the Moon out. On a night when moonlight leaves half the stars or fewer, the plan says "Moonlight may interfere" and gives no darkness reason. The factor used for ranking includes the Moon.

Darkness differences are small at the dark end: a sky at the brighter edge of level 1 scores about 0.96, and one at the brighter edge of level 2 about 0.82. A Milky Way seen on a visit (`skySeen`) is still the better evidence. Globe at Night observers near Bengaluru saw about 2.3 magnitudes fewer stars than this model predicts: see [reports/darkness-comparison.md](reports/darkness-comparison.md).

### Choices the proposal left open

- **Goals.** "milky-way" and "meteors" use the Darkest skies weights unless the person sets their own. "moon-and-planets" has its own weights: darkness 0.10, weather 0.40, travel 0.30, horizon 0.20, by judgement. It leaves moonlight out, and it uses Tonight's viewing hours (45 minutes after sunset to an hour before sunrise) instead of full darkness.
- **Targets.** For "milky-way" the target is the centre of the Milky Way. That target is not up at night in December and January, and the plan then says so for each place. For a shower, the target is the point its meteors come from, and for an eclipse of the Moon, the Moon. "meteors" with no particular shower has no target, because meteors appear all over the sky.
- **Events.** Only meteor showers and eclipses of the Moon can be planned for. Eclipses of the Sun happen in daylight and need eye protection, so they stay on Coming Up. An eclipse is planned only for its own night. A shower is planned for every chosen night, and its rate falls away from the peak. The event factor is 1 for "worth it", 0.5 for "maybe" and 0 for "skip". A shower's rate is cut by the darkness factor in place of today's moonlight allowance, because the darkness factor already includes the Moon.
- **Forecasts reach 9 days,** not 16. Destinations share Tonight's saved forecasts for each 10 km square, which are fetched 9 days ahead. Past 14 days Open-Meteo counts each request as more than one call, and forecasts that far out add little. Later nights get the typical share, labelled as such.
- **The weather factor** is the share of the night's usable hours that is good, not of the chosen window. Usable means dark, open to visitors, and with the target clear. Otherwise more cloud could move the window into darker hours and raise a score. Where haze is not forecast, a good hour counts as mixed at the low end.
- **The window** uses the longest good stretch if it lasts an hour, and otherwise the longest stretch that is not poor. A night with only a short good stretch but long mixed ones still gets a window. Whether a night has a window then depends only on its hours that are not poor.
- **Travel.** The limit and the groups use clear-road minutes, like the reachable areas. The rush-hour allowance moves the leaving time only. It applies on weekdays from 5 pm to 8 pm, by judgement, because TomTom does not publish fixed rush hours for Bengaluru. An unconfirmed road surface and unconfirmed parking each lower the low end by 0.1, by judgement.
- **Night closures** take out every hour that cannot be reached, or left again, without meeting the closure. This happens before the weather is read. With an overnight stay, only the journey there is checked.
- **The safety-note rule** needed a field that can be checked. A new confirmed fact, `afterDarkWarning`, holds a warning not to be there after dark, in the source's words. While it is set, `problems()` hides the place everywhere, not only in the planner.
- **"Closed that day"** has no data yet. Destinations record closed months, not days of the week, so only months are applied.
- **Ties.** Before the destination id, fewer unconfirmed facts wins. Otherwise a place with unconfirmed opening hours could win a tie on its id alone.
- **"Why not…?"** lists every published place left out, with its reason. A place suggested on one night does not list its other nights. Unpublished places are never named.
- **Outputs.** Each factor carries `details`, the only place technical words appear. A recommendation also carries the place's name. A refused request returns its problems in plain words.
- **Inputs.** The planner reads one `PlanWorld`: the region, destinations, trips, atlas readings, horizons, forecasts, clear-night records and showers. A trip carries clear-road minutes, kilometres, the kilometres inside the city, road warnings and closures. The pipeline will write trips to published destinations once there are any. How it should time them is still open ([Phase 5 report](reports/bengaluru-leads.md)).

### Always a plan: areas and your own spot (Phase 11, approved 29 December 2026)

Checked places are still ranked by `plan()`, exactly as above. A second function, `planOpen(request, world, sites)`, plans the sites nobody has checked: the darkest areas within the person's longest trip, and their own spot. It gives each site its best night, in the order given, or the reason it has none. Its result is shown after the checked places and is never ranked or mixed with them. Section 9's rules on publishing, checks and confirmed access cannot apply, because nobody has checked these sites. The others do: a trip of 3 hours or more needs a stay, a closure on a routed trip, no darkness, every hour poor.

- **Areas** come from the pipeline's `areas` step (`pipeline/cosmos_pipeline/areas.py`; rules in the [decision of 29 December 2026](decisions.md)). An area's trip is a routed trip like a destination's, always under 3 hours, so its rush-hour allowance and closures are worked out. An area is never an overnight stay. If the person asked to stay the night, the plan says "No overnight stay is confirmed here, so this plan is a return trip". Its darkness is the median of its square, with the change since 2014. Its first reason is "The darkest area within 45 minutes", for the shortest trip it is darkest for. Its limitations start with "Nobody has checked a place to stop here" and any restricted land the map marks within 4 km. Its horizon is unknown, with "it depends where you stop".
- **The person's spot** has darkness from the darkness grid at that point (`src/lib/map/grid.ts`), and a forecast for its 10 km square. Its trip is read from the reachable areas, so it is known only to a 15-minute step: `fewestMinutes` to `minutes`. The travel factor's range runs from the worst case at `minutes` to the best at `fewestMinutes`. It has no km, so the rush-hour allowance is unknown, and the leaving time says so. Its route is unknown, so night closures are not checked, and the plan says to look for them. A spot within 3 hours but past the person's limit is still planned, with "more than your limit" among its limitations, because the person chose it. A spot that may be 3 hours away, the last 15-minute step, is planned only when the person says they are staying, under D8, and otherwise the card says how to plan it. Past 3 hours, or with no road, the trip is unknown and the screen says Cosmos cannot plan it. Its limitations start with "Cosmos has not checked this spot".
- **Words.** Every card and trip plan says the site is not checked. The trip plan to an area says "Stop only where you are allowed to be at night", and its Before-you-go list starts with what that means. Live-traffic links go to the road an area's trip ends on, or to the spot.
- **Tests:** [open-plan.test.ts](../tests/open-plan.test.ts) and the pipeline's `test_areas.py` and `test_outputs.py`.

### Known limits

- **A short window scores the same as a long one.** Factors are averaged over the usable hours, so a camp that closes at 10 pm and one open all night can tie. The proposal does not weigh window length. Changing this needs a decision.
- **On a clear night the window can run until dawn,** because it is the longest stretch. The plan then says "You would be driving home after 1 am".

## 16. A spot anywhere in the six states

The Planner screen's report for one spot and one night (`src/lib/spot/report.ts`). The same models as the rest of this document, so a spot and a checked destination are judged alike, and the same rule: the same spot, night and data give the same report.

- **Samples** every 10 minutes from sunset to sunrise: the Sun's and Moon's positions, the darkness with Moon and haze (section 4) once the Sun is 18° down, the forecast hour's cloud, rain and haze, and the Milky Way's centre against the land.
- **The best hours:** of the runs that stay within 85% of the night's darkest, clearest moment, and never touch a forecast-poor hour, the one with the most good sky in it. A long run a shade below the top beats a few top minutes cut off by a cloudy spell. Only a forecast shapes them: the usual weather is two numbers a night, too coarse. On a night under way, hours already past are left out. A run shorter than 30 minutes is no best hours at all. The report then says why: the Moon is up for at least 80% of the dark hours, the forecast has cloud, or town light washes out the stars.
- **The answer:** within 9 days, `judge` from verdict.ts on the forecast, the Home screen's own rules, lowered to "Maybe" when town light or the Moon leaves fewer than 3 in 10 stars at best. Beyond, "Usually clear" (6 in 10 such nights clear or more), "Hit or miss" or "Usually cloudy", from NASA POWER, saying it is the usual weather, not this night's, and when the forecast will reach it. "Moonlit." when the Moon fills the dark hours.
- **The land:** sunset and sunrise as seen past it (the minute the Sun's top edge meets the land, with the air's bending of light), and things to look for only when 3° clear of it. The Milky Way's heart counts once 10° clear of the land in a fully dark sky. Haze thins with the spot's height above the land within 10 km.
- **Planets** count once 5° clear of the land: Venus, Jupiter, Saturn and Mars when brighter than magnitude 1.6; Mercury only in twilight.

## Sources checked on 27 December 2026

- Krisciunas and Schaefer 1991, [A Model of the Brightness of Moonlight](https://cta-redmine.irap.omp.eu/attachments/download/3619/1991PASP__103_1033K.pdf), PASP 103, 1033. Later work found it can underestimate moonlit sky brightness ([SAAO, 2022](https://arxiv.org/pdf/2205.07773)), one more reason it carries a range
- Crumey 2014, [Human Contrast Threshold and Astronomical Visibility](https://arxiv.org/abs/1405.4209), MNRAS 442, 2600. The simplified formula was read in [a 2017 review](https://arxiv.org/pdf/1709.09558)
- Falchi and others 2016, [The new world atlas of artificial night sky brightness](https://doi.org/10.1126/sciadv.1600377)
