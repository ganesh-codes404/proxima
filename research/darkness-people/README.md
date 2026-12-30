# People and light, through haze

The scripts behind [docs/reports/darkness-people.md](../../docs/reports/darkness-people.md), and how the two numbers in `pipeline/cosmos_pipeline/peopleglow.py` were set. Research only. The intermediate files keep observers' positions, so they stay outside the repo in a scratch folder `$W`. Only `research/generated/darkness-people.json`, with no positions, is kept.

From the repository root:

```sh
P=$PWD/pipeline
(cd pipeline && uv run python -I ../research/darkness-wide/gan_wide.py $P/cache $W/wide.json)   # Globe at Night, from the skycheck step's yearly files
node research/darkness-wide/sky.mjs $W/wide.json $W/wide-sky.json                             # Sun and Moon, with the app's engine
(cd pipeline && uv run python -I ../research/darkness-people/values.py $W/wide-sky.json $W/values.json)   # every model at each sighting; spreads light and people (cached)
node research/darkness-people/fit.mjs $W/values.json research/generated/darkness-people.json  # the two numbers and the fair test
```

`values.py` needs the 2025 sky glow and Hotham's rule in the cache (any darkness step makes them), the Black Marble 2025 tiles, and downloads WorldPop 2026 for India (16 MB) if it is missing. Spreading light and people at five hazes takes a few minutes, once.

If `fit.mjs` gives new numbers, copy `PEOPLE_SHARE` and `SCALE` into `peopleglow.py`, then make the map:

```sh
(cd pipeline && uv run python -m cosmos_pipeline.peopleglow)
```
