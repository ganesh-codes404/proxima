# The darkness model against what people saw

28 December 2026, Phase 9. Made with `npm run darkness-check`, from the pipeline's `skycheck` step. The numbers are in `research/generated/bengaluru/darkness-comparison.json`.

**In short:** Globe at Night observers around Bengaluru saw far fewer stars than the planner's model predicts: about 2.3 magnitudes fewer, at 31 of 32 places. The few sky-meter readings were about 1 magnitude brighter than the model. This data cannot say why, and it has only 3 places as dark as a destination should be. It does not change how places are ranked or described, but the star shares under "Details" are probably optimistic. No Cosmos visit has been recorded yet; visits remain the real test.

## What was compared

**The model,** as the planner runs it (`src/lib/planner/darkness.ts`):

- town light overhead from the 2015 atlas, plus a natural sky of 0.174 mcd/m²;
- what a sky meter would read: 22.0 magnitudes per square arcsecond for a natural sky, brighter with town light;
- the faintest star overhead, from Crumey (2014) with field factor F = 2: about 6.2 under a natural sky.

**Globe at Night** observations from 2006 to 2025, under CC BY 4.0. Observers say which of eight star charts matches their sky, each chart showing stars down to one magnitude from 0 to 7. Some also give a sky-meter reading.

**Visits** to Cosmos destinations, where a visitor records whether the Milky Way was clear, faint or not seen (`skySeen`). There are none yet.

## Which observations count

| Step | Observations |
| --- | --- |
| Inside Bengaluru's map area, clear sky, a usable chart or meter reading, and a position given to at least 2 decimal places | 837 |
| Left out: in twilight (Sun less than 18° below the horizon) | 12 |
| Left out: the Moon above the horizon | 36 |
| **Compared** | **789, at 57 places** |

Four problems in the files were found and handled:

- **The universal time is wrong in most Indian rows.** It is 5½ hours after local time instead of before. Local times cluster between 8 and 11 pm, so universal time is worked out from local time. Before this fix, 839 of 880 observations fell in daylight or twilight.
- **Some positions are guesses,** like 14.0, 77.5: tens of kilometres out. The atlas value there says nothing, so these 48 are left out.
- **Some meter readings are impossible,** such as 0, 6, 25 and 100. Readings outside 14 to 22.5 are dropped. 1,242 readings of 0 come from one cluster near Chennai.
- **One school-like cluster** near Chennai made 716 observations at two places in 2013. Observations are grouped by place (positions kept to 0.01°, about 1 km), and each place gives its middle value. So that cluster counts as two places, not 716 observations.

The file keeps positions only to about 1 km and drops observers' comments, because many observations are made at home.

## Results

Differences are observed minus expected. For charts, negative means fewer stars than the model says. For meters, negative means a brighter sky.

| Darkness level (atlas) | Places | Charts: middle difference (middle half) | Meters: middle difference |
| --- | --- | --- | --- |
| 1, darkest | 1 | −4.2 (one place) | none |
| 2 | 2 | −2.6 (−3.8 to −1.3) | none |
| 3 | 9 | −1.8 (−2.7 to −1.8) | −0.7 (one place) |
| 4 | 21 | −2.3 (−3.6 to −1.4) | −2.1 (one place) |
| 5, brightest | 24 | past the eyesight model's range | −1.0 (three places) |
| **All** | **57** | **−2.3 (−3.3 to −1.5), 32 places** | **−1.0 (−2.1 to −0.7), 5 places** |

Only 1 of the 32 places with chart answers saw as many stars as the model predicts. In the brightest places (level 5), the sky is past the range Crumey's approximation covers, so 35 chart answers there have nothing to compare with.

## What it means

**People saw consistently fewer stars than the model's faintest star, by about 2 magnitudes.** Several causes act together, and this data cannot separate them:

- **Eyesight and experience.** F = 2 is the value chosen in Phase 6. Eyesight alone would need F of about 17 to explain the whole gap.
- **Haze.** The faintest-star formula takes only the sky's brightness. It does not dim the stars themselves for haze in the air.
- **The charts' constellations are not overhead.** Light passes through more air there than at the zenith, which the model assumes.
- **Dark adaptation.** Observers may not have given their eyes time to adjust to the dark.
- **Coarse charts.** They come in whole magnitudes, so each answer is rough to half a magnitude.

**The meter readings point the same way, but are too few to rely on.** Four of the five read brighter than the model, by 0.7 to 3.4 magnitudes. That fits a sky that has brightened since the atlas's 2014 satellite data, which Phase 3's change check looks for. One reading in a city centre may simply have caught a street lamp.

**For the planner:**

- **Ranking is unaffected.** More town light always means fewer stars in the model, so places stay in the same order.
- **The darkness words are unaffected.** They are tied to the atlas authors' levels, not to a number of stars.
- **What is probably optimistic** is the share of stars, compared with a natural sky, given under "Details". That share depends on F and ignores haze.
- **The question that matters most is not answered.** That question is whether a level 1 or 2 destination is as dark as the model says. Only 3 places here are that dark, with one answer each.

## What was not changed

No rule changed. F, the haze coefficient and the darkness thresholds stay as approved in Phase 6. Changing them on this evidence would mix up eyesight, haze and data quality. Visits to destinations, recorded as `skySeen`, are the better test, and the check below runs as soon as there are any.

## Visits

When a visitor records the Milky Way at a destination, `npm run darkness-check` sets it against the atlas level there:

| Atlas level | The model expects |
| --- | --- |
| 1 and 2 | Milky Way clear |
| 3 | Milky Way faint (the sky is degraded overhead) |
| 4 and 5 | Milky Way not seen (Falchi and others 2016) |

A visit agrees, saw a darker sky than expected, or saw a brighter one. **None yet.**

## How to repeat

```sh
cd pipeline && uv run python -m cosmos_pipeline bengaluru skycheck   # downloads the yearly files once, into pipeline/cache
cd .. && npm run darkness-check
```

## Sources

- [Globe at Night maps and data](https://globeatnight.org/maps.php): yearly files, under CC BY 4.0. Credit: Globe at Night.
- Falchi and others 2016, [the World Atlas of Artificial Night Sky Brightness](https://doi.org/10.1126/sciadv.1600377), and [its data](https://doi.org/10.5880/GFZ.1.4.2016.001).
- Crumey 2014, MNRAS 442, 2600: the faintest star against a sky of given brightness, as used in `src/lib/planner/darkness.ts`.
