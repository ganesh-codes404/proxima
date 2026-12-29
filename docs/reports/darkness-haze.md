# Why people see fewer stars than the model: haze, towns and India

29 December 2026, after redesign Phase 2. The numbers are in `research/generated/darkness-wide.json`, made by the scripts in `research/darkness-wide/`. This follows the [Bengaluru comparison](darkness-comparison.md), which found observers saw about 2.3 magnitudes fewer stars than the model at 31 of 32 places, and could not say why.

**In short:** the model is right where the air is clean and the sky is dark: in Europe at levels 1 and 2, and in North America at level 2, people see what it predicts, within about 0.2 magnitudes (North America's 60 darkest places fall short by 1.2). It is wrong in two ways that matter in India. **Haze** dims the stars themselves, and Indian places average three times Europe's haze. **Towns** cost observers about another 1 to 1.4 magnitudes everywhere in the world, from nearby lights and eyes not yet used to the dark. Both corrections together, the town one learnt only outside South Asia, take the typical miss at Indian places from 2.3 to 1.0 magnitudes. Dark Indian sites are still predicted too bright, from too few places to say why. The proposal at the end was approved on 29 December 2026 and is now in the app.

## What was compared

- **Globe at Night, worldwide,** 2006 to 2025, CC BY 4.0: 155,136 clear-sky observations with a usable chart or meter reading and a position to 0.01°. 103,152 were made in full darkness with the Moon down. Each place (0.01°, about 1 km) counts once, with the middle of its observations, as in the Bengaluru comparison. Universal time is repaired wherever the files have it the wrong way round for the longitude, as they do in most Indian rows.
- **Haze:** VIIRS Deep Blue monthly aerosol optical depth at 550 nm (NASA, `AERDB_M3_VIIRS_SNPP`, collection 5201), 166 maps from March 2012 to December 2025, 1° cells. Each observation gets the map for its own month, or the average for that calendar month before March 2012 or where a cell has no value.
- **How much air the starlight crossed:** from the height of the constellation the observer compared (Orion, Leo, Crux and the rest) at the time of the observation.
- **The model** is the planner's own (2015 atlas, natural sky 0.174 mcd/m², Crumey with F = 2). "With haze" dims each star by k × air mass, with k = 0.107 e^(−height/8.2 km) for clean air, 0.02 for ozone, and 1.086 × aerosol optical depth for haze: the standard relation, not fitted.

## Results

Observed minus expected faintest star, in magnitudes; negative means fewer stars than the model says.

| Places | Haze (middle) | Level 1 | Level 2 | Level 3 | Level 4 |
| --- | --- | --- | --- | --- | --- |
| Europe, today's model | 0.14 | −0.23 | −0.20 | −1.62 | −1.54 |
| Europe, with haze | | +0.13 | +0.11 | −0.78 | −1.07 |
| US and Canada, today's model | 0.12 | −1.23 | −0.16 | −0.85 | −1.54 |
| US and Canada, with haze | | −0.95 | +0.17 | −0.46 | −1.16 |
| India, today's model | 0.43 | −3.22 | −2.36 | −2.01 | −2.32 |
| India, with haze | | −2.43 | −1.62 | −1.12 | −1.45 |

India has 7, 32, 68 and 142 places at levels 1 to 4; Europe has 37, 664, 3,446 and 2,230.

**Haze matters above about 0.3.** Within each level, places with haze below 0.3 all fall short by the same amount. Above 0.3 they fall short by 0.6 to 2.0 magnitudes more (level 2: −0.20 below 0.3, −1.12 from 0.3 to 0.45, −2.16 from 0.45 to 0.7).

**But it cannot be proved place by place.** Inside India alone, and inside Europe alone, hazier places do not show fewer stars (a slope of −0.02 ± 0.24 for India, where the standard relation says −1). A monthly average over a 1° square is a rough stand-in for the haze over one person on one night, and Globe at Night answers vary by two magnitudes between observers at the same level. The case for haze rests on well-established optics and on the comparison between countries, not on this data alone.

**Towns cost about a magnitude everywhere.** After haze, clean-air places outside South Asia (27,218) still fall short by 0.03, 0.34, 0.99 and 1.38 magnitudes at levels 1 to 4. Most Globe at Night observers look from home, near their own lights and without waiting for their eyes to adjust.

**Tested on India without fitting to India:**

| India, 249 places | Middle difference | Typical miss | Within 1 magnitude |
| --- | --- | --- | --- |
| Today's model | −2.31 | 2.31 | 12% |
| With haze | −1.43 | 1.54 | 35% |
| With haze and the town penalty | −0.20 | 0.99 | 50% |

At levels 3 and 4 the middle difference falls to −0.13 and −0.07. At levels 1 and 2 it is still −2.40 and −1.28, from 39 places in all. The one careful observer at a dark Indian site, near Pench in 2021 and 2022, read 21.74 and 21.78 on a sky meter where the model expects 21.85, and saw the chart the model expects.

**Brightening since 2014 does not show.** Sky-meter readings worldwide sit about 0.5 magnitudes brighter than the atlas in every year from 2008 to 2025, with no trend. The steady 0.5 is most likely how bright a natural sky reads on a meter, not town light. Kyba and others (2023) found skies brightening by 9.6% a year in the same charts; meters see less of the blue light of white LEDs.

## What it would mean on Home

Typical December haze for each place, the middle of the moonless range:

| Place | Level | Today | Typical December haze | A clear-air night (0.15) |
| --- | --- | --- | --- | --- |
| From Alwal, Hyderabad | 5 | 4 in 10 | 0 in 10 (haze 0.41) | 1 in 10 |
| Around Islampur, 43 minutes | 3 | 7 in 10 | 4 in 10 | 6 in 10 |
| Around Paladugu, 82 minutes | 2 | 9 in 10 | 5 in 10 (0.55) | 8 in 10 |
| Around Mittamidipalle, 171 minutes | 1 | 10 in 10 | 5 in 10 (0.59) | 9 in 10 |
| Around Poradu, from Bengaluru, 177 minutes | 1 | 10 in 10 | 8 in 10 (0.27) | 9 in 10 |
| Skandagiri summit | 3 | 7 in 10 | 5 in 10 (0.29) | 6 in 10 |

The town penalty is applied only to where people start, not to the dark areas they travel to, where nearby lights are not part of the sky.

## Proposal, approved 29 December 2026 and applied

1. **Dim the stars by the night's haze.** The faintest star loses k magnitudes overhead, with k from the haze forecast the app already receives for every hour of the next 7 days (Copernicus, through Open-Meteo, at 550 nm). Beyond 7 days, or where the forecast has no value, use the typical haze for that place and month from these VIIRS maps: a file of 12 months × about 200 cells for the six states. The reference "truly dark sky" becomes a natural sky in clean air (haze 0.05), so 10 in 10 stays possible.
2. **The same k for moonlight.** The moonlight model's k = 0.30, approved in Phase 6, equals a haze of about 0.16. The night's own k would brighten moonlit skies on hazy nights, as they are.
3. **A town penalty for where people start:** 0, 0.3, 1.0 and 1.4 magnitudes at levels 1 to 4 and above, from clean-air places worldwide, with a line saying that nearby lights cost stars.
4. **Unchanged:** F = 2, the atlas, the darkness words and levels (they describe a place, not a night), the ranking of places, and the Black Marble change.

## How to repeat

See `research/darkness-wide/README.md`. The Globe at Night files come from the Bengaluru `skycheck` step; the haze maps need the Earthdata token, as Black Marble does.

## Sources

- [Globe at Night maps and data](https://globeatnight.org/maps.php), CC BY 4.0. Credit: Globe at Night.
- VIIRS Deep Blue Level 3 monthly aerosol, `AERDB_M3_VIIRS_SNPP` collection 5201, from [LAADS DAAC](https://ladsweb.modaps.eosdis.nasa.gov/) (NASA).
- Falchi and others 2016, [the World Atlas of Artificial Night Sky Brightness](https://doi.org/10.1126/sciadv.1600377), and [its data](https://doi.org/10.5880/GFZ.1.4.2016.001), CC BY-NC 4.0.
- Kyba and others 2023, [Citizen scientists report global rapid reductions in the visibility of stars from 2011 to 2022](https://doi.org/10.1126/science.abq7781), Science 379, 265.
- Crumey 2014, MNRAS 442, 2600: the faintest star against a sky of given brightness.
- Stalin and others 2008, [Night sky at the Indian Astronomical Observatory during 2000–2008](https://arxiv.org/abs/0809.1745): India's best sites are as dark as good observatories elsewhere.
