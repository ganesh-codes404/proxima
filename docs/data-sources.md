# Data sources

Terms checked on 19 December 2026. Check again before relying on a source for something new.

## In use

| Source | Used for | Terms |
| --- | --- | --- |
| [astronomy-engine](https://github.com/cosinekitty/astronomy) 2.1.19 | All sky calculations | MIT |
| [GeoNames](https://www.geonames.org/) | Town names, states and coordinates | CC BY 4.0, credit required |
| [Open-Meteo](https://open-meteo.com/en/terms) | Cloud, rain and haze | CC BY 4.0, non-commercial use, 10,000 calls a day. A visible link is required beside the data |
| [d3-celestial](https://github.com/ofrohn/d3-celestial) | Star positions, brightness and colour | BSD 3-Clause. [Licence kept here](licences/d3-celestial.txt) |
| [NASA POWER](https://power.larc.nasa.gov/) | How often nights are clear each month, 2021 to 2025, from satellite records | Free to use. NASA asks for credit. Downloaded once, never called by the app |
| Jenniskens 1994, Astronomy and Astrophysics 287, 990-1013 | How fast four showers fade after their peak | Published figures, cited. Read from a [copy of the Dutch Meteor Society list](https://faculty.kfupm.edu.sa/PHYS/alshukri/Leonids/datalist.html), not the paper itself |
| [OpenFreeMap](https://openfreemap.org/) | Roads, lakes and town names on the Plan map and the place list | Free, no key or limit, may stop at any time. Credit to OpenFreeMap, OpenMapTiles and OpenStreetMap is required. It sees the visitor's internet address and the area being viewed |
| [MapLibre GL](https://github.com/maplibre/maplibre-gl-js) 6.22.0 | Draws the map | BSD 3-Clause |
| [World Atlas 2015](https://doi.org/10.5880/GFZ.1.4.2016.001) | Town light on the map and at each place. Read by the pipeline for each region's `darkness.json` and overlay, which the Plan map shows; the place list kept for regions without starting neighbourhoods still uses the picture from `scripts/build-sky-glow.mjs` | CC BY-NC 4.0, so non-commercial only. A 2016 note inside the download forbids sharing the files. The current record replaces it with this licence. Credit the dataset and [the paper](https://doi.org/10.1126/sciadv.1600377) |
| [NASA VIIRS Deep Blue aerosol, AERDB_M3_VIIRS_SNPP](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/AERDB_M3_VIIRS_SNPP), collection 5201 | Typical haze for each month over India, for nights beyond the haze forecast (`src/content/states/typical-haze.json`). 166 monthly maps, March 2012 to December 2025, downloaded 29 December 2026; checksum in `src/content/states/provenance.json` | NASA Earth science data: free and open. Download needs a free Earthdata account |
| [Globe at Night](https://globeatnight.org/maps.php), worldwide | Research only: testing the darkness model and haze (docs/reports/darkness-haze.md). Never in the app | CC BY 4.0, credit required |
| [NASA Black Marble VNP46A4](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/VNP46A4), Collection 2 | Whether an area may have brightened since 2014, in the pipeline. Tile h25v07 for 2014 and 2025, downloaded 27 December 2026. Hyderabad added h26v07 in Phase 10. Since Phase 11 (29 December 2026), the darkness grid's squares also need h25v06 and h26v06 for Hyderabad, and h26v07, h25v08 and h26v08 for Bengaluru, for the same years. Checksums in each region's provenance.json | NASA Earth science data: free and open. Download needs a free Earthdata account |
| Walker 1977, [PASP 89, 405](https://doi.org/10.1086/130142) | How town light fades with distance, to weigh the change since 2014 | Published law, cited |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/), the copy on AWS Open Data, files of 9 May 2022 | Heights for horizon profiles, in the pipeline. 43 tiles for Bengaluru, downloaded 27 and 28 December 2026; checksums in Bengaluru's provenance.json | [Copernicus WorldDEM-30 licence](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N10_00_E076_00_DEM/INFO/eula_F.pdf): free to use, copy, share and adapt, commercial use included. Anything made from it carries Copernicus's notice; what is shared with the public carries its disclaimer; nothing may suggest Copernicus endorses Cosmos. No account needed |
| Hirt and others 2010, [JGR 115, D21102](https://doi.org/10.1029/2010JD014067) | The refraction coefficient 0.13 for horizons, and how much it varies near the ground | Published paper, cited |
| [Rasterio](https://github.com/rasterio/rasterio) 1.5.2, with GDAL 3.12.2, and NumPy | Reading the atlas, the satellite files and the elevation tiles, drawing the overlay, and working out horizons, in the pipeline | BSD 3-Clause (Rasterio; NumPy, with bundled parts under 0BSD, MIT, Zlib and CC0), MIT (GDAL) |
| [go-pmtiles](https://github.com/protomaps/go-pmtiles) 1.31.2, from Homebrew | Packs the overlay's tiles into one file, in the pipeline | BSD 3-Clause |
| [pmtiles](https://github.com/protomaps/PMTiles) 4.5.0 | Reads the overlay in the app | BSD 3-Clause |
| [OSRM by FOSSGIS](https://routing.openstreetmap.de/about.html) | Drive times, asked for once and saved. In the pipeline, a second opinion on the trips checked by hand, each asked for once | OpenStreetMap data, ODbL. One request a second, no heavy use, credit and a "fix the map" link. The app never calls it |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Where each place is | ODbL, credit required |
| Geofabrik's extracts of OpenStreetMap, southern and western zones of 26 December 2026 | The six states: their borders and districts, 186,664 named places to search, restricted land, and roads and tracks for the best spots' way in (`src/content/states`) | ODbL 1.0, credit required. Shown on the Planner |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/), 124 squares over the six states and half a degree around | Coarse heights for a rough horizon anywhere (`terrain/`), and exact horizons for 2,425 named high places (`horizons/`) | Copernicus WorldDEM-30 licence: its notice and disclaimer are shown on the Planner |
| Geofabrik's extracts of OpenStreetMap, [southern zone](https://download.geofabrik.de/asia/india/southern-zone.html) and, for Hyderabad, [western zone](https://download.geofabrik.de/asia/india/western-zone.html), dated 26 December 2026 | Roads for travel times, starting neighbourhoods, built-up land and night closures, in the pipeline | ODbL 1.0, credit "© OpenStreetMap contributors". Files made from it are published under the ODbL |
| Official pages of [KSTDC](https://kstdc.co/mayura-hotels/), [Jungle Lodges and Resorts](https://www.junglelodges.com/), the [Indian Institute of Astrophysics](https://www.iiap.res.in/centers/vbo/) and [Karnataka Tourism](https://karnatakatourism.org/), and the [Bangalore Astronomical Society](https://bas.org.in/) | What each lead's source says, read on 28 December 2026, summarised with a link in the region file and the review sheet | Read only. Short quotations with links; nothing copied in bulk |
| [Global Human Settlement Layer, GHS-SMOD R2023A](https://doi.org/10.2905/A0DF7A6F-49DE-46EA-9BDE-563437A6E2BA), European Commission Joint Research Centre, the 2020 grid at 30 arcseconds, from the [copy on AWS Open Data](https://registry.opendata.aws/ghs-smod/), downloaded 29 December 2026 | Where each city is: its urban centre, inside which starting neighbourhoods are chosen, in the pipeline. The definition is the UN Statistical Commission's of March 2020 ([background document](https://unstats.un.org/unsd/statcom/51st-session/documents/BG-Item3j-Recommendation-E.pdf), page 6) | CC BY 4.0, as the AWS registry states; credit "Schiavina, Melchiorri and Pesaresi (2023), European Commission JRC". Credited on the Plan screen |
| [Valhalla](https://github.com/valhalla/valhalla) 3.9.3, in a container on this computer | Travel times, reachable areas and routes, in the pipeline | MIT |
| [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) and [Apple Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls) | "Check live traffic": a link that opens directions to the destination | Links only, carrying the destination and the way of travelling. Cosmos fetches nothing from either |
| [Globe at Night](https://globeatnight.org/maps.php), yearly files 2006 to 2025, downloaded 28 December 2026 | What observers saw near Bengaluru, to test the darkness model, in the pipeline's `skycheck` step. Never shown in the app | CC BY 4.0, credit Globe at Night. Checksums in Bengaluru's provenance.json and `research/generated/bengaluru/globe-at-night.json`, which keeps positions to about 1 km and no comments |
| [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder) 2026f | Times of day for night closures, inside Valhalla | ODbL 1.0 |
| Ministry of Road Transport and Highways, S.O. 1522(E), Gazette of India, 6 April 2018 | Top speeds in the pipeline: cars 120 km/h, two-wheelers 80 | A government notification. Read from a [copy of the Gazette page](https://www.acma.in/uploads/ciculer-attachement/FN-April2018-Speedlimits.pdf) |
| [NASA Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851) | The Milky Way (`milkyway_2020_4k.exr`) | Free to use. Credit NASA/Goddard Space Flight Center Scientific Visualization Studio, with Gaia DR2: ESA/Gaia/DPAC |
| [NASA CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) | The Moon's colour (`lroc_color_16bit_srgb_4k.tif`) and heights (`ldem_16_uint.tif`), from the Lunar Reconnaissance Orbiter | Free to use. Credit NASA's Scientific Visualization Studio |
| [Solar System Scope](https://www.solarsystemscope.com/textures/) | Maps of Mercury, Venus, Mars, Jupiter, Saturn and its rings. Based on NASA pictures, with colours tuned by its makers | CC BY 4.0, credit required |
| [Hubble, heic0601a](https://esahubble.org/images/heic0601a/) | The Orion Nebula | CC BY 4.0. Credit NASA, ESA, M. Robberto and the Hubble Space Telescope Orion Treasury Project Team |
| [d3-celestial](https://github.com/ofrohn/d3-celestial) `stars.8.json` | The 8,874 stars drawn behind the labelled ones, and the planner's star counts (`src/content/star-counts.json`, 41,411 stars, with the file's checksum) | BSD 3-Clause, see `docs/licences/d3-celestial.txt` |
| NASA planet pages and [fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) | Facts and sizes on the close-up screens | Cited on each screen |
| [Capacitor](https://capacitorjs.com/) 9.2.0 | Wraps the screens as an iPhone app | MIT |
| The device's own fonts: SF Pro and SF Mono on Apple devices, the nearest system faces elsewhere | All text. No font file is downloaded or shipped with Cosmos (since 29 December 2026; Archivo and IBM Plex before) | Used through the operating system, as any app does. Apple's licence does not allow bundling SF Pro into a web page, so Cosmos never does |
| [IMO 2027 Meteor Shower Calendar](https://www.imo.net/meteor-shower-calendar-2027/) | Shower positions and rates | No reuse terms found. Values are credited, the wording is ours, and permission should be requested |

## Used only to test our calculations

| Source | Checks | Terms |
| --- | --- | --- |
| [NASA JPL Horizons](https://ssd-api.jpl.nasa.gov/) | Positions, darkness, rise and set times, and how the Moon and planets are turned | One request at a time, with contact details. Never call it from a website |
| [Yale Bright Star Catalogue](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=V/50) | Star positions and the identity of every star in a pattern, checked once by hand | Public catalogue |
| [US Naval Observatory](https://aa.usno.navy.mil/data/MoonPhases) | Moon phases | Public data service |
| [NASA eclipse pages](https://eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html) | Lunar eclipses | Public reference pages |

## Planned

| Source | For | Open question |
| --- | --- | --- |
| [Survey of India](https://onlinemaps.surveyofindia.gov.in/Digital_Product_Show.aspx) | National boundary, only if the map ever shows a border | Are there limits on reusing the free files? |
| [Lorenz light pollution atlas](https://djlorenz.github.io/astronomy/lp/) | Newer sky glow than 2015 | No licence stated. Needs permission |
