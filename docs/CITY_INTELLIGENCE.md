# City intelligence: stargazing regions

> **Status: approved 27 December 2026.** The region and destination records are built (Phase 1, `src/lib/core/contracts.ts`). The data layers are not. No number in this document has been invented. Where a value must be measured or derived, the document says how, and it is marked *to be derived*.

## 1. The idea

A city is where a trip starts. A **stargazing region** is everywhere a trip from that city could reasonably go. For Bengaluru that reaches well beyond the city, into the countryside, hills and neighbouring states. The city's boundary plays no part in finding destinations. What matters is how long the drive takes from where the person actually starts.

## 2. The region record

A region is a settings file in the pipeline and a generated `region.json` in the app. In TypeScript terms:

```ts
type Region = {
	id: string; // 'bengaluru', the same as the city's id
	name: string; // 'Bengaluru', from the city
	state: string; // from the city
	reference: GeoPoint; // the city's GeoNames point, from src/content/cities.ts
	timezone: 'Asia/Kolkata';
	/** The map's area. It must lie wholly inside India, so no national border is ever on screen. */
	mapBox: { west: number; south: number; east: number; north: number };
	zones: Zone[]; // default time bands; people can change them
	modes: Mode[]; // ways of travelling covered
	origins: Origin[]; // supported starting neighbourhoods
	data: DataVersion[]; // what each layer was built from
};
type Mode = 'car' | 'two-wheeler';
type Zone = { id: 'quick' | 'outing' | 'dark' | 'destination'; fromMinutes: number; toMinutes: number | null };
type Origin = {
	id: string;
	name: string; // as OpenStreetMap names it, e.g. a suburb
	at: GeoPoint; // snapped to the nearest drivable road
	osm: string; // e.g. 'node/123456'; the record it came from
	group: string; // a cell about 10 km wide; one travel file per group
};
type DataVersion = { layer: string; source: string; url: string; version: string; retrieved: string; licence: string; checksum: string };
```

Default zones, from the brief: quick escape 0 to 45 minutes, weekend outing 45 to 90, dark-sky escape 90 to 180, and destination experience 3 hours or more. The Plan screen groups them into three categories (decision D8 in [ARCHITECTURE.md](ARCHITECTURE.md)).

## 3. Bengaluru, the first region

| Item | Value or method | Status |
| --- | --- | --- |
| Reference point | 12.97194 N, 77.59369 E, from GeoNames | Already in `src/content/cities.ts` |
| Where people start | Places tagged `place=suburb`, `quarter` or `neighbourhood` in OpenStreetMap inside the city's urban centre, plus villages and hamlets the city has grown around. Each is moved to the nearest drivable road, then thinned so no two are closer than 3 km, well-known names first (those with a Wikidata or Wikipedia link). The list is reviewed by hand and committed with OpenStreetMap ids | **72 derived** in Phase 10 (104 in Phase 2, by the old rule), [waiting for review](reviews/bengaluru-origins.md) |
| The city | The urban centre that holds the city's point, in the European Commission's Global Human Settlement Layer for 2020 (GHS-SMOD R2023A): 1 km cells with at least 1,500 people per km², in a cluster of at least 50,000, as the UN Statistical Commission defined it in 2020. Until Phase 10 it was land OpenStreetMap marks as built-up, which covers too little of Hyderabad ([report](reports/hyderabad-region.md)) | **919 km²**, derived in Phase 10 |
| Region extent | All areas reachable by car within 3 hours, the end of the longest band that has one, from any starting point, plus 10 km | **Derived** in Phase 2 |
| Map box | The smallest box around that extent, tested to lie wholly inside India | **75.3° to 80.1° E, 10.8° to 15.3° N**, tested |
| Road data | Geofabrik's Southern Zone extract of OpenStreetMap, dated 26 December 2026 (562 MB), cut to 73.5° to 81.5° E, 9° to 17° N | **Downloaded**, checksum matched |
| First leads | [research/candidates-bengaluru.md](../research/candidates-bengaluru.md): five to call first, three to look into, five rejected with reasons | Exists |
| Traffic context | TomTom's 2025 index puts the average at 36 min 9 s per 10 km, and the evening rush at 45 min 27 s. Bengaluru Traffic Police dispute the peak-hour figure, giving 34.5 minutes against TomTom's 38 | Published figures, used only as described in section 6 |

## 4. Layer A: light pollution

### Sources

| Source | What it is | Terms | Use |
| --- | --- | --- | --- |
| [World Atlas of Artificial Night Sky Brightness](https://doi.org/10.5880/GFZ.1.4.2016.001) (Falchi and others, 2016) | Modelled brightness of the sky overhead, caused by artificial light. About 1 km cells, made from 2014 satellite data. It models how light spreads through the air, and is calibrated with ground measurements. Its natural sky is 22.0 mag/arcsec², which it equates with 174 μcd/m² | CC BY-NC 4.0, non-commercial only. Already in use | **The base of the darkness value** |
| [NASA Black Marble, VNP46A4](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VNP46A4) | Light seen from space each year, corrected for moonlight and the atmosphere. About 500 m cells, 2012 to now | Free and open. Download needs a free NASA Earthdata account | **How much has town light grown since 2014?** It raises the atlas |
| [EOG annual night lights, version 2](https://developers.google.com/earth-engine/datasets/catalog/NOAA_VIIRS_DNB_ANNUAL_V22) | Similar yearly composites, 2012 to 2024 | Google's catalogue calls it public domain. *To confirm* on the publisher's own page | Fallback for Black Marble |
| [Lorenz light pollution atlas](https://djlorenz.github.io/astronomy/lp/) | A newer atlas, built with similar methods | No licence stated | Only with written permission |

### Method

1. **Darkness at a destination** is the 2025 sky glow (since 30 December 2026): the atlas's artificial sky brightness, raised by step 2, compared with the natural 174 μcd/m². The atlas models light spreading through the air, so this is brightness of the sky, not light measured from space.
2. **Growth since the atlas.** Compare Black Marble's 2025 light with its 2014 light. Light from each patch of ground within 100 km is weighted by distance to the power -2.5 (Walker's law), because dark places take most of their glow from distant towns. This is done in 0.05° squares and blended between their middles; a square whose ground the satellite saw less than 90% of takes its neighbours' growth. The growth never goes below 1, and multiplies the atlas in [skyglow.py](../pipeline/cosmos_pipeline/skyglow.py). Satellites see little of the blue light from white LEDs, so the real rise is probably larger: where the growth is 1.5 or more, the words say the sky may be brighter still. Settings: `[darkness.change]` in the region file. See the [Phase 3 report](reports/bengaluru-darkness.md), which first measured the change, and [decisions.md](decisions.md) for the switch. Before 30 December 2026 the growth only flagged an area and widened the planner's range.
3. **A second model** (since 30 December 2026): Hotham's rule (2026, CC BY 4.0) on the same 2025 light, made beside the sky glow on the same cells. Against Globe at Night neither model ranks places better, so the planner shows the two as the ends of a range, the brighter at the low end ([decisions.md](decisions.md)).
4. **Words** use the atlas authors' own levels, already in `src/lib/map/glow.ts`. For example, at level 3 the Milky Way is lost. There are no Bortle classes.
5. **Overlay:** the 2025 sky glow's grid becomes map tiles in one PMTiles file per region, coloured with the existing ramp in `glow.ts`. The caption gives the data year, 2025, and says how it was made.
6. **Checking against the real sky:** [place-checks.md](place-checks.md) already asks visitors whether the Milky Way is visible on a clear, moonless night. Those notes are kept beside the model's value, so the two can be compared: `npm run darkness-check`, built in Phase 9. Readings from a sky-quality meter would be a later addition.

### What not to do

- Turn light measured from space into Bortle classes.
- Project trends forward.
- Treat a dark area as a place anyone may visit.

## 5. Layer B: terrain and horizon

### Sources

| Source | Terms | Use |
| --- | --- | --- |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | Free to use. Changed or derived products must carry Copernicus's attribution notice. On AWS, no account needed | **Main elevation data** |
| SRTM GL1 | Public domain | Cross-check, and fallback |

Both are surface models. They include tree canopy and buildings in part, with cells about 30 m wide. They miss nearby trees, walls and lamp posts, so visitors still record near obstructions.

### Method

For each destination and lead:

- Work out the height of the horizon in each whole-degree direction.
- Step outwards from an observer at eye height, about 1.6 m above the ground.
- In each direction, take the steepest angle to the land, allowing for Earth's curve and the usual bending of light near the ground (coefficient 0.13).
- Look out to about 50 km. Increase that where high hills lie farther away.

The result is 360 angles, each to 0.1°.

As built in Phase 4 ([report](reports/bengaluru-horizon.md)):

- **Every cell counts in every direction it covers,** so each value is the highest land within half a degree either side.
- **Ground within 90 m is left out.** There a 30 m model mostly shows the trees and buildings at the spot.
- **Within 50 km every 30 m cell counts.** Beyond, 270 m blocks at their highest cell.
- **Reading continues until not even land 2,695 m high could stand above the horizon found.** That is Anamudi, the highest south of the Himalayas. From hilltops that is up to about 320 km.
- **SRTM was not needed:** an independent second method and known heights did the checking.

The horizon is used for:

- the Milky Way's bright centre, low in the south-east to south,
- meteor shower origins,
- eclipses near the horizon,
- planets,
- a simple "open sky" measure.

### Tests

- A synthetic cone-shaped hill has a known answer.
- Flat ground gives a horizon just below level.

## 6. Layer C: access and travel

### Tools

| Tool | Terms | Role |
| --- | --- | --- |
| OpenStreetMap, from [Geofabrik](https://download.geofabrik.de/asia/india.html) | ODbL | Roads and their tags |
| [Valhalla](https://valhalla.github.io/valhalla/) | MIT | Travel-time tables, reachable areas and routes, run on this Mac in a container. Images exist for Apple's chips |
| OSRM | BSD 2-Clause, in Homebrew | Cross-check for car times only |

### Outputs

- **A table of travel times** from every starting point to every destination and lead, by car (Valhalla's `auto`) and by two-wheeler (`motorcycle`, chosen over `motor_scooter` in the [Phase 2 report](reports/bengaluru-travel.md)). Valhalla's matrix supports both. Where the matrix finds no way because the last stretch is private, as at a hotel that admits only guests' cars, each trip is asked for on its own and carries a warning. Travel times to leads are kept in `research/generated/`, never in the app's files.
- **Reachable areas** from each starting point, in 15-minute steps to 3 hours. Our settings raise Valhalla's limits of 4 contours and 120 minutes to 12 and 180.
- **Routes** to published destinations, drawn on the map.
- **Road warnings** for the last part of each route: unpaved surfaces, tracks, fords, roads marked private or no entry, and roads closed at certain times.

### Being honest about time

- **Clear-road times only.** Valhalla's times assume clear roads, using road types and speed limits from OpenStreetMap. Speed limits are often missing in India. Show these times as "on clear roads", never as a traffic prediction.
- **Rush-hour allowance, decision D10.** For the part of the route inside the city's urban centre, add the gap between TomTom's average and evening rush figures for that hour. Label the result an estimate.
- **Live traffic.** Every trip has a "Check live traffic" link that opens the person's own maps app.

### Night closures

Some highways through forests and tiger reserves close at night.

- **Check the map data.** Done in Phase 2: 9 roads are tagged, and Valhalla obeys every one it could be tested on. The highways through Bandipur are not tagged.
- **Otherwise keep our own list,** reviewed by hand, with a source for every closure.
- **Exclude the trip** when the route uses a closed road at the planned time, for that night and hour.

### Checking travel times

Compare 10 to 20 trips with times read from a maps app at a quiet hour, recorded by hand with the date. The allowed difference is a judgement, set in the tests.

### Licence

The travel files are made from OpenStreetMap. OSMF guidance says routing data counts as a database under the ODbL, and whether travel times count as one is unsettled. To be safe, publish the files under the ODbL, with credit.

### Public transport

Later. The only Bengaluru bus timetable feed found is unofficial, taken from the Namma BMTC app. An official feed is not confirmed, and inter-city buses are not covered.

## 7. Layer D: destinations

### The record

The record grows out of today's `Place` type, keeping its rule that every fact is either confirmed, by a visit, phone call or official link with a date, or not confirmed.

| Brief asks for | Field |
| --- | --- |
| Name and coordinates | `name`, `at`, `pin` (exact place, or only the village or lake it belongs to) |
| Type of location | `kind`: state-run stay, camp, observatory, viewpoint, private stay, public open space |
| Access permissions | `nightAccess`: open, stay required, booking required or closed. `hours` and `closedMonths`. Also `visitorsWelcome` |
| Safety information | `safetyNotes`: list of confirmed notes. `afterDarkWarning`: a confirmed warning not to be there after dark, which hides the place |
| Parking | `parking`: on site, roadside, none |
| Facilities | `toilets`, `food`, `water`, `stay`, `phoneSignal` |
| Horizon quality | Calculated profile, plus `horizonNotes` from visits |
| Darkness | Calculated atlas value and change, plus `skySeen` from visits, such as "Milky Way seen" on a given date |
| User reports | `reports`: date, kind, summary, open or resolved, what was done. An open report hides the destination |
| Last verified | The date of each fact's check, `recheckBy` (at most six months) and `secondReview` (as today) |

Calculated fields carry their source and date.

### Statuses

| Status | Meaning | Where it appears |
| --- | --- | --- |
| `candidate` | Found by the pipeline, not yet looked at by a person | Review sheets only |
| `draft` | A person is checking it | The developer's own computer, clearly marked, never in the finished app |
| `published` | Night access confirmed and a second person has reviewed it | Everywhere, until its check expires |
| `paused` or `rejected` | Hidden, with the reason | Nowhere |

### Finding leads

These are leads only. None of them proves anything.

- Official stays: Karnataka's state tourism hotels (KSTDC), Jungle Lodges, and forest departments
- Observatories and astronomy clubs
- OpenStreetMap tags: `tourism=camp_site`, `tourism=viewpoint`, `natural=peak`, `man_made=observatory`, and rural guest houses
- A scan for dark areas within reach, used to decide where to search

### Screening out early

- **Protected areas:** OpenStreetMap's `boundary=protected_area` and `leisure=nature_reserve`. A lead inside one is flagged "restricted unless an official stay".
- **Military areas.**
- **No WDPA.** Its terms count even an individual's use as commercial, and forbid passing the data on without permission.

As built in Phase 5 ([report](reports/bengaluru-leads.md)):

- **Leads** are in the region file, each with its official page, what the page says, and the day it was read. Bengaluru has 12.
- **The screen** reads 582 areas from the map, each judged by its own tags. Five leads are inside a sanctuary or reserved forest on the map, and three are within 1 km of an edge. Military land is flagged, and candidates on it are left out.
- **Map candidates:** 45 places to stay, 20 viewpoints and 138 peaks, at atlas level 2 or darker and within 3 hours. They wait for a desk check in the sheet.
- **The review sheet** is [reviews/bengaluru.md](reviews/bengaluru.md), made by the pipeline. It keeps every answer people write.

### Rules

- A dark area is not a destination. Since Phase 11 (approved 29 December 2026), the Plan screen suggests the darkest areas within reach, always as areas nobody has checked and never as places to stop ([decisions.md](decisions.md)).
- Unknown access means the place is never recommended.
- A reported problem hides the place at once, then someone investigates (as today).

### Reports from visitors

At first through a "Report a problem" link that opens an email or form. A maintainer checks each report and changes the record. Nothing is written to a server.

## 8. Provenance and refresh

- `provenance.json` for each region lists every layer: source, version or date, licence, the command that made it, and a checksum.
- Each generated file starts with the same facts.
- Downloads are cached outside the project, with checksums, so a run can be repeated exactly.
- Refresh map data and travel times every few months, satellite data yearly, and destination checks at least every six months, as today.

## 9. Adding a city

No code changes should be needed:

1. Add `pipeline/regions/<city>.toml` with the reference point and rules for starting points.
2. Run the pipeline. Review the list of starting neighbourhoods.
3. A test checks that the map box lies wholly inside India.
4. Make the lead list and review sheets. Check places by phone or visit, then get a second review.
5. Publish destinations. The region appears in the app.

## 10. Open questions

- ~~Are two-wheeler travel-time tables supported by Valhalla?~~ Yes, for `motorcycle` and `motor_scooter`.
- ~~Which night closures are tagged in OpenStreetMap, and does Valhalla follow them?~~ See the [Phase 2 report](reports/bengaluru-travel.md). Our own list, with official sources, is needed for Bandipur.
- What is the confirmed licence of EOG's night-light data?
- ~~Will you open a NASA Earthdata account (decision D11)?~~ Yes. The change since 2014 was worked out on 27 December 2026.
- Is 1.5 the right ratio for "may have brightened"? All 7 Bengaluru leads cross it, from 1.66 to 3.30. See the [Phase 3 report](reports/bengaluru-darkness.md).
- Is 90 m the right distance of nearby ground to leave out of a horizon? Revisit once visits record what is near each place. See the [Phase 4 report](reports/bengaluru-horizon.md).
- How should destinations get drive times that do not shift with the other places in a request? Valhalla's matrix moved some lead times by up to 24 minutes when leads were added. See the [Phase 5 report](reports/bengaluru-leads.md).
- Should rural resorts, tagged `tourism=hotel` or `leisure=resort`, join the map candidates?
- Where should a visitor stand at Nandi Hills and Devarayanadurga? Their map points sit about 100 m from higher ground that sets their horizons.
- ~~How many starting neighbourhoods does Bengaluru need for every person to be within about 2 km of one?~~ With 3 km spacing, 72 put 77% of the urban centre within 2 km of one, and none of it more than 5.4 km away (Phase 10). In Phase 2, by the old rule, 104 put 74% of the land mapped as homes within 2 km.

## Sources checked on 27 December 2026

- Falchi and others, 2016, [Science Advances](https://doi.org/10.1126/sciadv.1600377) and [arXiv](https://www.arxiv.org/pdf/1609.01041)
- [NASA Black Marble user guide](https://www.earthdata.nasa.gov/s3fs-public/2025-05/BlackMarbleUserGuide_Collection2.0.pdf)
- [Copernicus DEM licence notes](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)
- OSMF [Produced Work guideline](https://osmfoundation.org/wiki/Community_Guidelines/Produced_Work_-_Guideline) and [Trivial Transformations guideline](https://osmfoundation.org/wiki/Community_Guidelines/Trivial_Transformations_-_Guideline)
- [Protected Planet terms](https://www.protectedplanet.net/c/terms-and-conditions)
- [TomTom Traffic Index, Bengaluru](https://www.tomtom.com/traffic-index/bengaluru-traffic), and the [Deccan Herald report](https://www.deccanherald.com/india/karnataka/bengaluru/slow-traffic-bengaluru-cops-counter-tomtom-traffic-index-survey-numbers-3902490) of the traffic police's figures
- [Unofficial BMTC timetable feed](https://mobilitydatabase.org/feeds/gtfs/mdb-2595)
