# Town light from people as well as satellites

30 December 2026, the owner's request: "use of population density mapping as well, we can corelate the population density with the light that will be emitted … use the latest 2025/2026 datasets", and "the app should be confident when suggesting things while backing it up with the most recent data not data from 2014". The numbers are in `research/generated/darkness-people.json`, made by the scripts in `research/darkness-people/`. The model is [peopleglow.py](../../pipeline/cosmos_pipeline/peopleglow.py). The app does not read it yet: switching the screens and their credits over is the frontend round's.

## The model

Each place's light is its NASA Black Marble 2025 light plus a share for its people (WorldPop Global2, 2026, 1 km, CC BY 4.0). Satellites see little of the blue light of white LEDs, which replaced most of India's street lamps after 2015, so where people are, the satellite undercounts. The light spreads to the sky overhead elsewhere by Simoneau and others' published point spread functions (2021, MNRAS 504, 951), which change with haze: haze brightens the sky near a town and dims it far away. Each place is read at its typical haze for the month, from NASA's VIIRS Deep Blue maps. Nothing in it comes from 2014: the 2015 atlas and its 2014 light are not used at all.

Two numbers are fitted, and nothing else:

| Number | Value | How it was set |
| --- | --- | --- |
| A person's share | 0.0048 nW·cm⁻²·sr⁻¹·km² | At the middle of the 71 places where observers reported a star chart, people and satellite light count equally |
| The scale | 7.14 × 10⁷ | The middle of 17 sky-meter readings on dark, moonless nights matches the model. 95% range −2 to +0.75 magnitudes |

The sky-meter readings are few, and an earlier check found some doubtful (four city-centre readings that read like dark countryside). A second anchor agrees with them: over land the new map's middle value is 1.04 times the 2025 sky glow, which inherits the 2015 atlas's calibration against thousands of readings worldwide. The middle half of places sit between 0.59 and 1.79 times it: light moves from empty country towards where people live.

## The fair test

Globe at Night, 2006 to 2025, in the six states: places where observers reported a star chart on a dark, moonless night, judged by the middle of what was seen there. Rank agreement says how well a map puts those places in the order observers saw them (1 is perfect, 0 is chance). The 95% ranges come from resampling places 2,000 times. Only places that no map puts past the star-count model are kept, so every map is judged on the same places.

| Map | All years (71 places) | 2006 to 2016 (44) | 2019 to 2025 (23) |
| --- | --- | --- | --- |
| People and light, typical haze (new) | **0.16** (−0.08 to 0.35) | **0.31** (0.06 to 0.56) | **−0.12** (−0.53 to 0.41) |
| Light only, typical haze | 0.13 | 0.25 | −0.18 |
| 2025 sky glow (the app now) | 0.08 | 0.19 | −0.28 |
| Hotham's rule, 2025 light (the app now) | 0.11 | 0.22 | −0.18 |
| 2015 atlas | 0.05 | 0.21 | −0.30 |

Gain over the 2025 sky glow, with 95% ranges: +0.08 (−0.04 to +0.20) for all years, +0.12 (−0.05 to +0.31) for 2006 to 2016, +0.16 (−0.04 to +0.41) for 2019 to 2025.

**What it says.** The new model is the best of the five in every period, and adding people helps in every period. But no single gain clears zero at 95%: Globe at Night in the six states is too thin and too noisy to prove it. An earlier run on a slightly smaller set (57 places, with 2025 people) found a gain of +0.23 (+0.03 to +0.62) for 2019 to 2025, the one range above zero. The physics points the same way as the data, which is why the model is offered. It is not proof.

The sky meters agree on the level: the median meter reading minus the model is 0 for the new model (by construction), −0.21 for the 2025 sky glow, and +0.63 for Hotham's rule, which reads too bright.

## What it would change

Over all land the level holds: 1.04 times the 2025 sky glow at the middle. At the 90 best spots, the dark places Cosmos suggests, it is brighter: 1.62 times at the middle, the middle half 1.06 to 2.26 times. 59 spots keep their level, 29 go one level brighter, and 2 go one darker. Rural India is full of villages, so counting people adds light around even the darkest spots: the village lamps that satellites barely see. If the model is right, the app has been a little too kind to its darkest suggestions. Which spots rank best has not been worked out yet: that waits for the switch.

## Limits

- WorldPop 2026 is a projection from the 2011 census, the latest India has; the 2027 census is under way.
- Simoneau's PSFs are for summer, 550 nm, obstacles 9 m high and 5% of light sent upwards, fitted out to about 72 km; beyond that the slope is carried on, which is a judgement.
- One person counts the same everywhere, in a village and a city centre. A city's lights per person differ, and the satellite light carries that.
- The 13 bands (the typical year, then each month) are made, but the app has no use for the monthly ones yet.
