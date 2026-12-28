# Phase 10: Hyderabad (paused at starting neighbourhoods, 28 December 2026)

Phase 10 asks whether Hyderabad can work with no change to the app's code, which tests whether the design works for any city. The pipeline now handles a second region. The run stopped at the starting neighbourhoods. The rule that picks them depends on how much land people have mapped as built-up, and Hyderabad's map has too little of that. Choosing another rule changes how the product decides where people start, so it waits for a decision. Nothing for Hyderabad has reached the app.

## What is built

- **Several extracts, merged.** A region can name several of Geofabrik's dated extracts. Each is cut to the region's box, then they are merged, and objects that appear in both, along a border, count once. Three hours from Hyderabad reaches Maharashtra, which is in Geofabrik's western zone, so Hyderabad uses the southern and western zones of 26 December 2026. Bengaluru still uses one extract, and its provenance records exactly what it did before.
- **Separate routing tiles for each region,** in `pipeline/cache/valhalla/<region>/`, so building one never overwrites another. Bengaluru's tiles were moved into their own folder after a check that they were built from the same map and limits. The build was not repeated, and Bengaluru's router still answers. Its provenance now names the new folder in the tile commands. Nothing else in it changed.
- **Review sheets the pipeline did not write are left alone.** Each sheet the pipeline writes starts with its own title. If the file is there with another title, the step stops before doing any work. Hyderabad's sheet, `docs/reviews/hyderabad.md`, was written by hand. The leads step would have overwritten it.
- **Leads can be given by position.** A lead with no OpenStreetMap record can give its position instead, never both. Hyderabad's nine drafts are listed as leads with their records' positions, sources and words. A test checks that they match `src/content/destinations/hyderabad.ts`. Once the run is finished, they will get travel times, darkness and horizons for review. None of this reaches the app.
- **Hyderabad's settings,** in `pipeline/regions/hyderabad.toml`. Everything that is not about the place is copied from Bengaluru's settings unchanged. The box is about 440 km across, as for Bengaluru: 74.5° to 82.5° E, 13.4° to 21.4° N.
- **Tests** now check the settings of every region, not only Bengaluru's.

## What the run did

| Step | Result |
| --- | --- |
| Extracts | Western zone downloaded (226 MB), and its MD5 matched Geofabrik's. Both zones were cut and merged into 255 MB: 39.7 million nodes, 5.1 million ways |
| Routing tiles | Built in about a minute. 754 MB |
| Starting neighbourhoods | **12 points, from 51 km² of built-up land.** Bengaluru has 104, from 799 km² |

The run stopped there. Its output is not committed. It takes 8 seconds to make again.

## The problem

The built-up area is land OpenStreetMap marks as residential, commercial, industrial or retail. Patches less than 300 m apart are joined, and the piece that contains the city's point is kept. In Hyderabad, much less land is marked this way:

| | Hyderabad | Bengaluru |
| --- | --- | --- |
| Land marked built-up within 60 km of the city's point | 255 km² | 659 km² |
| Of the 314 km² within 10 km of the point | 40 km² | 75 km² |
| Named suburbs, quarters and neighbourhoods within 15 km | 1,281 | 1,131 |
| Share of them inside the built-up area: patches joined at 300 m (the rule) | 12% | 69% |
| ... joined at 500 m | 19% | 85% |
| ... joined at 1 km | 47% | 97% |

The city is there on the map: Hyderabad has more named neighbourhoods near its centre than Bengaluru has. What is missing is the land-use outlines between them. Joining patches 1 km apart still leaves out half of them. A different setting can't fix this, because the rule depends on how much land people have outlined.

With the 12 points, Kukatpally would be 10.2 km from the nearest one and Miyapur 13.3 km. Both are beyond the Plan screen's 10 km, so neither would get plans. Gachibowli would plan from a point 8.3 km away, so its trip times would start in the wrong place.

## Options

1. **Use a satellite map of where people live: recommended.** The EU's Global Human Settlement Layer has a "degree of urbanisation" grid. It covers the world in 1 km cells from 1975 to 2030, in 5-year steps, and one of its classes is "urban centre" (code 30). It is CC BY 4.0, from the European Commission's Joint Research Centre, and can be downloaded with no account. It would replace OpenStreetMap's land use as the built-up area, so every city is measured the same way, however well it is mapped. Starting points would still be OpenStreetMap's named places, 3 km apart (decision D4). This adds a data source and a provenance layer. Bengaluru's starting points would be made the same way, and they are not yet reviewed. The JRC's documentation sites redirected to an outage page today. Before use, the version and the urban-centre definition must be read there.
2. **Use OpenStreetMap only:** count named suburbs, quarters and neighbourhoods as the city where they lie close together, whatever the land use. This adds no source, but it is a rule of our own, with a distance to choose by judgement.
3. **Give Hyderabad a wider joining distance.** At 1 km it gets 493 km², but that still leaves out half the named neighbourhoods. Not recommended.
4. **Keep the rule and accept 12 points.** Not recommended, for the reasons above.

## Still to do once a rule is chosen

- Run the pipeline steps for Hyderabad: starting neighbourhoods, travel, closures, darkness and horizon. The travel step should also confirm that every reachable area stays inside the two extracts. Chhattisgarh and Odisha, in Geofabrik's central and eastern zones, are expected to lie beyond three hours.
- Point Hyderabad's entry in `src/content/regions.ts` at the pipeline's `region.json`. This is content, not code.
- **One line of app code will have to change:** `REGION` in `src/lib/map/region.ts`. It reads Hyderabad's map box to place the place list's glow picture, which was drawn for the hand-made box of December 2026. Once Hyderabad's box comes from the pipeline, `REGION` must keep the old box as a fixed value, or the picture will be misplaced. So the "no change to the app's code" test finds one link that shouldn't be there.
- Check `/plan` from a Hyderabad start in the browser. The drafts should be listed in development and never suggested.

## The drafts' re-checks

The roadmap says the drafts would need re-checking because their checks will have expired. They were checked on 19 December 2026, and each must be re-checked by 19 June 2027, so none is due yet. When they are due, someone has to make calls or visits.
