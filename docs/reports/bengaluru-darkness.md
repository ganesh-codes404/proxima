# Bengaluru darkness: Phase 3 report

27 December 2026. Every number below comes from files the pipeline wrote, listed in [provenance.json](../../src/content/regions/bengaluru/provenance.json).

## In short

- **The atlas is now read by the pipeline,** with Rasterio. It reads the same numbers as the file's raw bytes at 36 points across the region. It gives the same level as the old Node script for all 9 Hyderabad drafts.
- **`darkness.json`** holds the atlas value, its level and the change since 2014 for each destination. Bengaluru has no destinations yet, so it is empty. The 7 leads with a map record are in `research/generated/bengaluru/darkness-leads.json`, which the app never reads.
- **The overlay:** 43 map tiles, zooms 4 to 8, in one 274 KB PMTiles file. They cover the map box at every zoom. The official `pmtiles` tool verifies the file. A second run writes the same bytes.
- **The dev map** at `/dev/map` shows the overlay, with "data year 2015" in its caption. It opens only while developing, and the finished site carries none of it.
- **The change since 2014 is worked out** from NASA Black Marble's 2014 and 2025 files, downloaded on 27 December 2026. The light around every one of the 7 leads has risen at least 1.66 times, so all 7 are flagged "may have brightened". Most of the rise comes from faint rural light near each lead. The bright city cores are flat or dimmer.
- **No Bortle class appears** in the app, the scripts, the pipeline or any generated file. A test checks this.

## Darkness at the leads

The atlas value in the cell each lead falls in. Leads are not destinations: nothing about them is confirmed.

| Lead | Town light, mcd/m² | Times a natural sky | Level | Light around it, 2025 ÷ 2014 |
| --- | --- | --- | --- | --- |
| Hotel Mayura Sangama, Mekedatu | 0.031 | 0.18 | 2 | 2.64 |
| Galibore Nature Camp | 0.031 | 0.18 | 2 | 2.21 |
| Vainu Bappu Observatory, Kavalur | 0.033 | 0.19 | 2 | 2.40 |
| Bheemeshwari camp | 0.038 | 0.22 | 2 | 2.27 |
| Devarayanadurga | 0.147 | 0.84 | 3 | 2.46 |
| Mayura Pavithra, Yediyur | 0.154 | 0.88 | 3 | 1.66 |
| Mayura Pine Top, Nandi Hills | 0.229 | 1.31 | 3 | 3.30 |

At level 2 the Milky Way is still visible. At level 3 the atlas authors say it is lost. The level comes from the atlas's 2014 data, so a rise since then means a place may now be brighter than its level says. The last column is satellite light weighted by distance, as described below. It is not sky brightness, and it is never turned into a level. Bharachukki has no map record yet, so it has no reading. The middle of Bengaluru reads 5.2 mcd/m², 30 times a natural sky, level 5.

## How it was checked

- **Known cells.** A made-up GeoTIFF on the atlas's own grid checks that a point reads the cell it falls in, right up to each edge. On the real atlas, Rasterio's numbers match a reader that takes the TIFF's bytes directly, as the Node script did, at 36 points. Bengaluru's centre and Kavalur keep the values read on 27 December 2026.
- **Band edges.** A value exactly on one of the atlas authors' edges stays in the darker level. The smallest step above goes to the next. The pipeline's numbers are compared with `src/lib/map/glow.ts` by a test that reads that file.
- **The overlay.** A reader written from the PMTiles specification finds every tile that touches the map box at every zoom, and the same bytes as the official tool for all 43. Every pixel outside the box is clear. Bengaluru and Kavalur have the right shade at zoom 8.
- **The atlas's own grid.** Its cells are 0.00833333° as stored in the file, slightly short of 1/120. The pipeline follows the file, as the Node script did.

## The overlay

The atlas's light is averaged into each zoom's own pixels, so a small bright town is neither lost nor exaggerated when zoomed out. It is coloured with the ramp the Places map already uses. At zoom 8 a map pixel is about 0.6 km, a little smaller than the atlas's 0.9 km cells, so the map enlarges zoom 8's tiles beyond that. The file is fetched whole, so it does not depend on the server answering partial requests. That matters for the iPhone app later.

ARCHITECTURE.md estimated "a few MB". The file is 274 KB.

## Change since 2014

The method is in [CITY_INTELLIGENCE.md](../CITY_INTELLIGENCE.md) section 4. It compares NASA Black Marble's yearly light for 2025 with 2014, the year of the satellite data the atlas was made from.

**One change from the plan.** The plan said "within set distances". The darkest leads take most of their glow from towns tens of kilometres away. A small circle would miss Bengaluru's growth, and a large one would let a distant city swamp a new resort next door. So light from each patch of ground within 100 km is weighted by distance to the power -2.5, Walker's law for how town light fades ([Walker 1977](https://doi.org/10.1086/130142)). Patches nearer than 1 km count as if at 1 km.

- **A ratio of 1.5 or more** says the area may have brightened. That threshold is a judgement. All 7 leads cross it, so for now it does not tell them apart.
- **Satellites see little of the blue light from white LEDs,** so the real rise is probably larger. Citizen scientists found skies brightening about 10% a year from 2011 to 2022 ([Kyba and others 2023](https://doi.org/10.1126/science.abq7781)).
- **Only patches with good or poor quality in both years count.** Gap-filled patches do not. If the counted patches hold less than 90% of the weighted ground, the change is "unclear".
- **The format** comes from the [Black Marble user guide, Collection 2.0](https://landweb.modaps.eosdis.nasa.gov/data/userguide/BlackMarbleUserGuide_Collection2.0_20241203.pdf), tables 11 and 12. The radiance is float32, fill −999.9, scale 1. Quality 0 means good, 1 poor, 2 gap-filled.

**On made-up data,** doubling light everywhere gives a ratio of 2. A new town 5 km away counts; the same town 88 km away barely does. Light beyond 100 km is left out, and gaps make the result "unclear".

### Checked on the real files

One tile covers every lead: h25v07, 70 to 80°E and 10 to 20°N. The 2014 file is 103 MB and the 2025 file 128 MB. Both are Collection 2, made with the same method. A second run writes the same bytes.

- **The right way up.** The files carry no map position, so the reader checks each file's own corner coordinates against its tile. Bengaluru, Hyderabad, Mumbai and Pune are bright. The Arabian Sea and Bandipur forest read zero. Bengaluru's centre mirrored across the tile is dim. The brightest cell in both years is at sea, at 19.4°N 71.3°E, most likely gas flares at the Mumbai High oil field. A test repeats these checks whenever the files are present.
- **Stored settings.** The files store no scale or offset, as the guide says. 99.9% of cells have the best quality flag, and only 16 and 15 cells are fill.
- **Where the rise is.** Across the tile, total light grew 2.17 times. Faint cells of 0.5 to 2 nW grew 1.94 times (median). Cells above 50 nW, the city cores, fell slightly, to 0.93. Mysuru's core fell from 64 to 36 nW, which looks like a change to LED streetlights. Within 15 km of Bengaluru's centre, light grew only 1.12 times. The share of the tile with any light went from 24% to 43%.
- **Not a shift in the noise floor.** Uninhabited forest stays dark: Kudremukh, Kali and the Sharavathi valley barely change, and the open sea stays at zero. The rise is where people live.
- **Not an artefact of the method.** Over a million cells were newly lit in 2025, most only just above the product's 0.5 nW floor. Counting only cells lit in both years, raising the floor to 1 nW, using falloffs of 2 and 3, or a reach of 50 km all leave every lead at 1.5 or more. The lowest are Yediyur at 1.53, with a falloff of 3, and Kavalur at 1.61, counting only cells lit in both years.

**The token stays private.** It is read from the `EARTHDATA_TOKEN` environment variable or from `~/.edl_token`, and only if no other user of this computer can read that file. It is sent only to NASA's LAADS server. Redirects are refused, so it cannot be passed on, and it is never printed.

### Getting a token

The downloaded files stay in `pipeline/cache`, so the step reruns without a token. A new year or region needs one. Tokens last 60 days.

1. Sign in at [urs.earthdata.nasa.gov](https://urs.earthdata.nasa.gov), and choose **Generate Token**.
2. Copy the token, then in Terminal run `(umask 077; pbpaste > ~/.edl_token)`. Never paste it into a chat.
3. **Sign in once at [ladsweb.modaps.eosdis.nasa.gov](https://ladsweb.modaps.eosdis.nasa.gov)** with the same account. Until then LAADS sent every download to its licence page, even with a valid token, and even for open MODIS files. The pipeline now says so when it happens.

## Not changed

- **The Places map** still draws Hyderabad's glow from `src/content/sky-glow.png`, made by `scripts/build-sky-glow.mjs`. Its screenshot is unchanged. The script stays until Hyderabad moves to the pipeline.
- **Tonight's rule** is unchanged (decision D6).

## Open questions

- **The rise threshold of 1.5.** All 7 leads cross it, so it says only that the whole area around Bengaluru has brightened. A higher threshold, or comparing each place with the region's typical rise, would tell places apart. It changes nothing in the app until there are destinations.
- **Whether a place's reading should consider its surroundings,** for example the darkest cell within a short walk. For now it is the cell the place falls in, as before.

## Sources

- [World Atlas of Artificial Night Sky Brightness, dataset](https://doi.org/10.5880/GFZ.1.4.2016.001), and [Falchi and others 2016](https://doi.org/10.1126/sciadv.1600377)
- [VNP46A4 product page](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VNP46A4), and the [Black Marble user guide, Collection 2.0](https://landweb.modaps.eosdis.nasa.gov/data/userguide/BlackMarbleUserGuide_Collection2.0_20241203.pdf)
- [Walker 1977, PASP 89, 405](https://doi.org/10.1086/130142)
- [Kyba and others 2023, Science 379, 265](https://doi.org/10.1126/science.abq7781)
- [PMTiles version 3 specification](https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md)
