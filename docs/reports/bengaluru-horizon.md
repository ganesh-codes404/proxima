# Bengaluru horizons: Phase 4 report

28 December 2026. Every number below comes from files the pipeline wrote, listed in [provenance.json](../../src/content/regions/bengaluru/provenance.json).

## In short

- **Elevation** comes from Copernicus DEM GLO-30, 30 m cells, from the free copy on AWS. The pipeline downloads only the tiles land could matter from: 39 for Bengaluru's leads, 1.3 GB, kept outside Git. Each download is checked against the server's MD5 and recorded with its own checksum.
- **A horizon profile** for each place: the height of the land in all 360 whole-degree directions, to 0.1°. The 7 leads with a map record have one. Bharachukki still has no position.
- **`horizon.json`** holds profiles for destinations. Bengaluru has none yet, so it is empty, apart from Copernicus's notice and disclaimer. The leads' profiles are in `research/generated/bengaluru/horizon-leads.json`, which the app never reads, with [a picture of all seven](../../research/generated/bengaluru/horizon-leads.svg).
- **Made-up land gives the known answers:** flat ground, a cone-shaped hill, a hilltop, a distant peak and a pillar close by. A second, independent method agrees on the real profiles.
- **A second run writes the same bytes.**

## The horizon at the leads

Leads are not destinations: nothing about them is confirmed.

| Lead | Ground | Highest point of the horizon | Land that sets it | Lowest | Toward the south (135° to 225°), at most |
| --- | --- | --- | --- | --- | --- |
| Hotel Mayura Sangama, Mekedatu | 377 m | 8.3°, toward 214° | 0.8 km away | 1.6° | 8.3° |
| Hotel Mayura Pine Top, Nandi Hills | 1,452 m | 11.8°, toward 14° | 0.1 km away | −0.8° | −0.5° |
| Galibore Nature Camp | 387 m | 17.4°, toward 182° | 0.9 km away | 1.4° | 17.4° |
| Bheemeshwari camp | 406 m | 10.1°, toward 11° | 4.0 km away | 1.5° | 6.0° |
| Vainu Bappu Observatory, Kavalur | 707 m | 2.1°, toward 221° | 12 km away | −0.4° | 2.1° |
| Mayura Pavithra, Yediyur | 746 m | 1.9°, toward 282° | 7.5 km away | −0.1° | 1.5° |
| Devarayanadurga | 1,155 m | 13.5°, toward 282° | 0.1 km away | −0.7° | 6.7° |

Directions count from north, 90° east. Negative angles lie below level: from a hill, the plain all round falls away below the eye.

What the profiles say, for whoever checks these places:

- **The valley lodges sit inside their walls.** Galibore's valley side stands 17° high to the south, 0.9 km away. Acrux, the brightest star of the Southern Cross, never rises more than about 14.5° there (declination −63.1°), so it would never clear the valley side. Mekedatu and Bheemeshwari are enclosed less.
- **The observatory and Yediyur are open all round,** below 2.1° in every direction.
- **Nandi Hills and Devarayanadurga are set by ground about 100 m away.** At the Nandi Hills hotel, the summit plateau rises about 25 m within 100 to 150 m to the north and north-east, and a surface model includes treetops. Devarayanadurga's map point, which OpenStreetMap marks as the summit, lies 35 m below land 175 m to the west-north-west; the highest ground within 500 m is 1,197 m. The profile is right for those exact points, but a visitor would stand somewhere more open. Both are open to the east and south, below level.
- **Flat-topped blocks in the picture are single patches of ground close by.** At 100 m one 30 m cell covers 17° or more of the horizon.

## How it is worked out

The method is in [CITY_INTELLIGENCE.md](../CITY_INTELLIGENCE.md) section 5. The settings, with the reason for each, are in `[horizon]` in [the region file](../../pipeline/regions/bengaluru.toml).

- **Eyes 1.6 m above the ground,** at the place's map position. The ground's height is interpolated between the four nearest cells.
- **Every cell of land counts in every direction it covers,** as seen from the eye. So each value is the highest land within half a degree either side of its direction. A narrow peak between two directions is never missed, and a hill close by fills all the directions it spans. Each cell is treated as a 30 m square at its own height, which errs on the side of a higher horizon close by.
- **The Earth's curve, and light bending near the ground.** Land drops below a level line by distance² / 2R. Bending makes the Earth look larger: R divided by (1 − 0.13), 0.13 being Gauss's coefficient, the usual value in surveying ([Hirt and others 2010](https://doi.org/10.1029/2010JD014067)). The same paper shows that close to the ground the coefficient swings widely with the temperature. A change of 0.3 moves land 50 km away by 0.07° and land 100 km away by 0.13°; land within 10 km by less than 0.01°.
- **Ground within 90 m is left out.** At that range a 30 m surface model mostly shows the trees and buildings at the spot itself, which visitors record ([place-checks.md](../place-checks.md)). By judgement.
- **How far to look.** Within 50 km every 30 m cell counts. Beyond, land is read in 270 m blocks, each at its highest cell, so a peak is never smoothed away. The pipeline keeps reading until not even land 2,695 m high could stand above the horizon already found. That is Anamudi, the highest land in India south of the Himalayas. The pipeline stops with an error if any tile is higher. From Nandi Hills and Devarayanadurga this meant looking 280 to 320 km; from the valley lodges 70 to 78 km. More land can only raise a horizon, so the distance found from the first 50 km is always enough, and the pipeline checks this.
- **Sea.** Squares that are all sea have no tile. The bucket's readme says to take them as 0 m, and the pipeline does: five squares in the Bay of Bengal. The tile list it relied on is recorded with its checksum.

## How it was checked

- **Made-up land with known answers** (`pipeline/tests/test_horizon.py`):
  - Flat ground gives 0.038° below level in every direction: the dip of the horizon from 1.6 m.
  - A cone 500 m high, 5 km away, gives exactly the angle to its peak, 5.67°. Its slopes fall away to either side, the two sides mirror each other, and beyond its base the ground is flat again.
  - From the top of the same cone, the horizon dips 0.67° in every direction, as theory says for 501.6 m. That point lies 86 km out, so this also checks that the pipeline looks beyond 50 km. Stopping at 50 km would have given −0.77°.
  - A peak 2,000 m high, 80 km away, shows at exactly the right angle.
  - A pillar about 180 m away fills the 27 directions its width covers, and disappears when the limit for nearby ground is set beyond it.
- **Reading the tiles** (`pipeline/tests/test_terrain.py`). Made-up tiles in Copernicus's own layout, with heights that say where they are, check that a window across two tiles reads every height in its place. They also check the case where a window's edge falls on a whole degree, that sea reads 0, and that each 270 m block takes its highest cell. A changed file, or one higher than 2,695 m, stops the run.
- **Known heights.**
  - Doddabetta: the highest cell reads 2,632.7 m, 100 m from its published summit (2,637 m at 11.402417 N, 76.736722 E).
  - Anamudi: the land near it reads 2,680 m.
  - Bengaluru's centre: 915 m.
  - Summits read a few metres low in a 30 m model, as expected. The observatory's published height cannot check anything: sources give about 750 m (the Indian Institute of Astrophysics), 725 m and 700 m. The model reads 707 m at the map point.
- **An independent second method.** It marches along each exact direction every 5 m and interpolates heights between cells, instead of counting whole cells. Started beyond the reach of the 90 m limit, it agrees closely with the published profiles. The median difference per lead is 0.04° to 0.24°, and the march never comes out more than about 0.4° higher. Where the published profile is higher, by up to a few degrees, it is always ground within a few hundred metres, where counting whole cells errs high on purpose.
- **The same bytes twice.** A second run from the cached tiles takes 17 seconds and writes identical files.

## Licence

The [Copernicus WorldDEM-30 licence](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N10_00_E076_00_DEM/INFO/eula_F.pdf) comes with every tile. It allows use, copying, sharing and adapting, worldwide and free, with no non-commercial clause. Article 6 asks three things, and `horizon.json` carries the words for the first two:

- Anything made from the data carries the notice "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved".
- Any licence or legal notice covering what is shared with the public carries the sentence "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30".
- Nothing may suggest that Copernicus endorses Cosmos.

The app shows nothing made from the horizons yet. When the Plan screen does (Phase 8), it must show the notice, and the disclaimer wherever Cosmos states its terms.

## Changes from the plan, and judgements

- **SRTM was not used.** [CITY_INTELLIGENCE.md](../CITY_INTELLIGENCE.md) listed it as a cross-check and fallback. The independent second method and the known heights did the checking instead, and Copernicus covered every square needed. Its download needs an Earthdata sign-in at another NASA archive.
- **Judgements to review:** leaving out the nearest 90 m; the 50 km and 270 m blocks; the refraction coefficient; and counting whole cells close by, which errs high.
- **The highest point's distance** is recorded for each lead, so a reviewer can tell distant hills from ground close by. The plan did not ask for it.
- **The download was larger than guessed:** 39 tiles, 1.3 GB, because the hilltops see so far.

## Not changed

- **Tonight's rule** (decision D6), the Places map and every screen. The app reads nothing new. `src/lib/regions/horizon.ts` only describes the file and reads a direction from a profile, for the planning engine later.

## Open questions

- **Where to stand at Nandi Hills and Devarayanadurga.** Their map points are not where a visitor would watch from. The review sheets (Phase 5) could ask for the viewing spot.
- **Whether 90 m is the right distance to ignore,** once visits record what is really nearby.
- **The observatory's map point** is somewhere on its campus, not at the telescopes. For a profile this barely matters: its horizon is set by land 12 km away.

## Sources

- [Copernicus DEM on AWS Open Data](https://registry.opendata.aws/copernicus-dem/), its [readme](https://copernicus-dem-30m.s3.amazonaws.com/readme.html), and the [collection description](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM), for the EGM2008 heights and the point layout
- [Hirt and others 2010, JGR 115, D21102](https://doi.org/10.1029/2010JD014067), on the refraction coefficient
- [Anamudi](https://en.wikipedia.org/wiki/Anamudi), 2,695 m, and [Doddabetta](https://en.wikipedia.org/wiki/Doddabetta), 2,637 m
- [Vainu Bappu Observatory, Indian Institute of Astrophysics](https://www.iiap.res.in/centers/vbo/)
