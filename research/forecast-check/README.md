# How good are the forecasts of a clear night?

The scripts behind [docs/reports/forecast-confidence.md](../../docs/reports/forecast-confidence.md). They check 2025's forecasts of a clear night, made 0 to 7 days ahead, against what NASA's satellite record saw. They write `research/generated/forecast-check.json`, every number, and `src/content/forecast-skill.json`, the small file the app uses to turn a forecast into odds.

The test squares are every other one-degree square, like a chessboard, holding a listed town in the six states: 51 squares. Run from the repository root:

```sh
python3 -I research/forecast-check/fetch.py power                     # NASA POWER hourly cloud, 2011 to 2025, about 2.5 MB a square
python3 -I research/forecast-check/fetch.py forecasts best_match 2025  # one model at a time; each takes a while
python3 -I research/forecast-check/fetch.py forecasts ecmwf_ifs025 2025
python3 -I research/forecast-check/fetch.py forecasts gfs_seamless 2025
python3 -I research/forecast-check/fetch.py forecasts jma_seamless 2025
(cd pipeline && uv run python -I ../research/forecast-check/verify.py)
(cd pipeline && uv run python -I ../research/forecast-check/climatology.py)  # which usual odds predict a year best, and the 2017 step
```

The answers are cached in `pipeline/cache/forecast-check`, so a stopped fetch can start again. One year of one model for 51 squares counts as about 1,300 of Open-Meteo's 10,000 free calls a day. Running the four models side by side is fine: each runs one request at a time, far under the limit of 600 calls a minute. In December 2026 Open-Meteo answered year-long requests slowly, sometimes in minutes.

The clear-night odds the app uses beyond the forecast are made by `npm run clear-odds` (scripts/build-clear-odds.mjs), with the same satellite record from 2017.
