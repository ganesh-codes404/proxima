# How sure Cosmos can be about a clear night

30 December 2026, the owner's request: "need to increase the confidence level of predicited weather … the app should be confident when suggesting things while backing it up with the most recent data", and "the model also needs to be confident for upto 2 months of prediciton". This round is the backend only: the services, the data and the engine. No screen reads them yet. The numbers are in `research/generated/forecast-check.json`, made by the scripts in [research/forecast-check](../../research/forecast-check/README.md).

## The short answer

- **Tonight to a week ahead, Cosmos can now say how often it has been right.** It averages four weather models instead of reading one, and turns their cloud into odds fitted on every night of 2025 in the six states. When the four together said a window would be clear, it was clear 85% of the time tonight and 80% a week ahead. Going by the usual weather for the date alone, a "clear" call was right 75% of the time.
- **Two months ahead, nobody can forecast one night's cloud, and Cosmos won't pretend to.** What it can say confidently is how often that date is clear, from nine years of satellite records, and that number is now better made. A long-range forecast may nudge it, never more than a tenth of the way.
- **No model predicts perfectly.** Each verdict will keep saying how sure it is and what it rests on.

## What "how good" means here

Truth is NASA POWER's hourly cloud (CERES SYN1deg, seen by satellite) over each one-degree square, the record Cosmos already uses for its clear-night odds. A window is clear when the cloud averages 30% or less, the same cut-off as tonight's verdict. There are two windows, both in India time: the evening, 8:30 pm to 12:30 am, and before dawn, 2:30 to 5:30 am.

The forecasts are Open-Meteo's saved runs for 2025: what each model said 0 to 7 days before each night, at the middle of the square. The test squares are every other one-degree square holding a listed town in the six states, set out like a chessboard: 51 squares. Every night of 2025 had all four models' runs at all 51 squares: 37,230 windows (51 squares, 365 nights, two windows each), at every lead.

The score is the Brier score: the mean squared gap between the odds given and what happened, so lower is better. Skill is how much of the usual weather's score a forecast removes: 0 means no better than the usual odds, 1 would be perfect. The usual odds in this test come from 2017 to 2024 only, so 2025 never predicts itself. Each model's cloud is turned into odds by a small fitted formula, checked fairly: it is fitted on four fifths of the squares and scored on the fifth it never saw, five times over.

## 1. The usual odds, made better

Before any forecast, Cosmos needs to know how often a date is clear. The app read a table of each month's clear nights from 2021 to 2025. Two things were wrong with it.

**Five years is few, and months are coarse.** Clear nights in the six states change fast around the monsoon: Bengaluru's evenings are clear about 70% of the time in early January and under 10% from late May to early October. A calendar month blurs that.

**The satellite record has a step, so older years can't simply be added.** At some squares NASA POWER's clear nights jump in 2017 or 2018, when Meteosat-8 replaced Meteosat-7 over the Indian Ocean (February 2017). In the Western Ghats, at 17.5° N, 73.5° E, evenings were clear 27 to 33% of the time each year from 2011 to 2016, then 46 to 65% every year after. At 13.5° N, 75.5° E the step comes in 2018. Averaged over all squares there is no step, which is why it is easy to miss. Years before 2017 are left out.

Each year from 2017 to 2025 was held out in turn and predicted from the others (335,274 nights, `climatology.py`):

| The usual odds from | Brier score |
| --- | --- |
| Months of 2021 to 2025, what the app used | 0.1475 |
| Months of 2017 to 2025 | 0.1454 |
| 31 days around the date, 2011 to 2025 | 0.1445 |
| **31 days around the date, 2017 to 2025** | **0.1430** |

The last one is the new `src/content/clear-odds.json` (`npm run clear-odds`): every one-degree square with a listed town, 303 in all, with 24 values through the year for each window, read in between by straight lines. It is 44 KB.

## 2. Four models are better than one

Skill against the usual odds, for 2025's nights (higher is better):

| Forecast | Tonight | 1 day | 2 days | 3 days | 4 days | 5 days | 6 days | 7 days |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open-Meteo's best match | +0.23 | +0.22 | +0.20 | +0.18 | +0.17 | +0.14 | +0.13 | +0.07 |
| ECMWF IFS | +0.18 | +0.14 | +0.14 | +0.13 | +0.12 | +0.12 | +0.10 | +0.07 |
| NOAA GFS | +0.18 | +0.15 | +0.12 | +0.11 | +0.09 | +0.08 | +0.07 | +0.06 |
| JMA | +0.24 | +0.19 | +0.17 | +0.15 | +0.13 | +0.12 | +0.11 | +0.09 |
| **Mean of the four** | **+0.30** | **+0.27** | **+0.24** | **+0.23** | **+0.20** | **+0.19** | **+0.17** | **+0.11** |

Every model beats the usual weather at every lead, and skill falls the further ahead. The mean of the four beats each of them at every lead: tonight by 0.06 over the best single model, a week out by 0.02. Each model gets a different part of the cloud wrong, so their errors partly cancel. Since this round the weather service asks for all four in one request (Open-Meteo counts it as more calls) and gives their mean, with how far apart they are (`cloudModels`, `cloudSpreadPct`). A wide spread is a reason to say "uncertain".

In plain words, for the mean of the four, calling a window clear when its cloud averaged 30% or less:

| Days ahead | Said clear, was clear | Said cloudy, was cloudy | Right either way | Nights |
| --- | --- | --- | --- | --- |
| Tonight | 85% | 85% | 85% | 37,230 |
| 1 | 87% | 84% | 85% | 37,230 |
| 2 | 85% | 84% | 84% | 37,230 |
| 3 | 85% | 83% | 84% | 37,230 |
| 4 | 84% | 83% | 83% | 37,230 |
| 5 | 84% | 82% | 82% | 37,230 |
| 6 | 83% | 81% | 82% | 37,230 |
| 7 | 80% | 79% | 79% | 37,230 |
| The usual odds alone | 75% | | 81% | 37,230 |

"Right either way" is only a little better than the usual odds alone tonight (85% against 81%), and a week out it is slightly worse (79%). Most nights in the six states are cloudy, so "cloudy" is an easy call, and the usual odds make it for most of the year. The gain is in clear calls, 85% right against 75%, and that is the call that sends someone driving out of town. It is also in the odds themselves: the skill above counts how sure each forecast was, not only yes or no.

Odds, not a yes or no, are what Cosmos will show. `forecastClearPct(cloud, usual, daysAhead)` turns the mean cloud over a window, and the usual odds for the date, into odds with the formula fitted on these nights. Its numbers are in `src/content/forecast-skill.json`. They are kept between 1% and 99%: one night in a hundred goes against any forecast.

## 3. Up to 92 days ahead

The new outlook (`/api/outlook`, [worker/outlook.ts](../../worker/outlook.ts)) gives every night up to 92 days ahead, with a basis for each:

| Days ahead | Forecast it rests on | How much it moves the usual odds |
| --- | --- | --- |
| 0 to 15 | ECMWF IFS ensemble: 51 runs, 15 days, renewed twice a day | Days 0 to 7: 0.90, 0.82, 0.73, 0.68, 0.62, 0.57, 0.52 and 0.34, set from how fast the four models' skill fell above (0.9 tonight, scaled by skill). Days 8 to 15: down in a straight line to 0.10 |
| 16 to 46 | ECMWF EC46: 51 runs, every 6 hours, 46 days, renewed daily | 0.10 to day 21, 0.05 to day 30, then 0.03 |
| 47 to 92 | ECMWF SEAS5: 51 runs, renewed monthly | 0.03 to day 60, then none |
| Any, if those fail | The usual odds | None |

So on the ensemble day 8 counts 0.31, day 10 0.25, day 12 0.19 and day 15 0.10; on EC46 day 20 counts 0.10 and day 30 0.05; on SEAS5 day 45 counts 0.03 and day 61 nothing.

Each night's odds are the usual odds moved that share of the way towards the share of runs that came out clear. EC46 and SEAS5 became open data on 1 October 2025, and Open-Meteo serves them. Their weights are a judgement, not a measurement: Open-Meteo keeps no record of their past runs, so they can't be checked the way the 7-day forecasts were. The limit of forecasting the weather on a given day is generally put at about two weeks (Zhang and others 2019, Journal of the Atmospheric Sciences 76, 1077, for mid-latitudes), and cloud is among the hardest things to forecast. So they are trusted little, and every night says which forecast it rests on. To check them, the outlooks served can be saved and scored against POWER once a few months have passed.

One real request, for the square near Bengaluru (13.5, 77.5) on 30 December 2026, counted 78 of Open-Meteo's 10,000 calls a day and gave this for the evening window:

| Night | Days ahead | Forecast it rests on | Runs say clear | Usual odds | Cosmos says |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | 0 | ensemble | 86% | 59% | 83% |
| 2026-12-31 | 1 | ensemble | 82% | 60% | 78% |
| 2027-01-02 | 3 | ensemble | 86% | 60% | 78% |
| 2027-01-06 | 7 | ensemble | 51% | 62% | 58% |
| 2027-01-09 | 10 | ensemble | 64% | 63% | 63% |
| 2027-01-13 | 14 | ensemble | 53% | 62% | 60% |
| 2027-01-19 | 20 | extended | 59% | 60% | 59% |
| 2027-01-29 | 30 | extended | 57% | 57% | 57% |
| 2027-02-13 | 45 | seasonal | 70% | 56% | 56% |
| 2027-02-28 | 60 | seasonal | 76% | 60% | 60% |
| 2027-03-31 | 91 | seasonal | 70% | 52% | 52% |

Tonight and the next few nights stand well above the usual odds, because 51 runs agree. Two weeks out the answer is nearly the usual odds; two months out it is the usual odds. That is the honest shape of a forecast. On the three nights shown that rest on SEAS5, its runs came out clear far more often than the usual odds (70 to 76% against 52 to 60%), which looks like a bias in its cloud, one more reason it moves the odds so little.

**What it costs.** Each square's runs are saved and shared by everyone asking near it: the ensemble for 12 hours, EC46 for a day, SEAS5 for a week. A square costs about 54 calls a day. The outlook stops fetching once the day's count reaches 5,000, leaving the rest for tonight's weather, so it can serve about 90 squares a day. When it can't fetch, it serves the usual odds and says so.

## What is still uncertain

- **One year of forecasts.** 2025's monsoon was not every monsoon. The formula should be refitted each year; `verify.py` does it in a few minutes from cached runs.
- **The truth is a satellite's view of a 110 km square,** not the sky over one hill. A clear square can hide a cloudy valley, and the reverse.
- **The calibration is fitted on the usual odds of 2017 to 2024 over a 31-day window,** while the app reads clear-odds.json, 2017 to 2025 at 24 points. The two differ by a few points at most.
- **Weights beyond a week are judgements.** They are set low on purpose.
- **No forecast is perfect,** and Cosmos must never say a night will be clear. It can say how often nights like it have been.

## How it was checked

| Check | Result |
| --- | --- |
| `tests/outlook.test.ts` | 26 tests: the usual odds through the year, the weights, the forecast odds, reading real ensemble and EC46 answers, the nights, the store and the daily limit |
| `tests/weather.test.ts` | 3 new tests on a real four-model answer, and the single-model answer still works |
| A live request | the outlook above, from Open-Meteo on 30 December 2026 |

## Sources

- NASA POWER hourly API, CLOUD_AMT from CERES SYN1deg: https://power.larc.nasa.gov/docs/services/api/temporal/hourly/
- Open-Meteo previous-runs API: https://open-meteo.com/en/docs/previous-runs-api
- Open-Meteo ensemble API: https://open-meteo.com/en/docs/ensemble-api
- Open-Meteo seasonal API, EC46 and SEAS5: https://open-meteo.com/en/docs/seasonal-forecast-api
- ECMWF open data, including EC46 and SEAS5 from October 2025: https://www.ecmwf.int/en/forecasts/datasets/open-data
- Brier score and skill score: Wilks, Statistical Methods in the Atmospheric Sciences, chapter on forecast verification.
- Zhang and others 2019, What is the predictability limit of midlatitude weather? Journal of the Atmospheric Sciences 76, 1077: https://doi.org/10.1175/JAS-D-18-0269.1
