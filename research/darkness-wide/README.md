# Globe at Night worldwide, with haze

The scripts behind [docs/reports/darkness-haze.md](../../docs/reports/darkness-haze.md). Research only: the app never reads their output. Intermediate files keep observers' positions, so they stay outside the repo; only `research/generated/darkness-wide.json`, with no positions, is kept.

From the repository root, with a scratch folder `$W`:

```sh
P=$PWD/pipeline
(cd pipeline && uv run python -I ../research/darkness-wide/gan_wide.py $P/cache $W/wide.json)          # needs the skycheck step's yearly files
node research/darkness-wide/sky.mjs $W/wide.json $W/wide-sky.json                                    # Sun and Moon, with the app's engine
(cd pipeline && uv run python -I ../research/darkness-wide/compare.py $W/wide-sky.json 0.014,0.087,0.688,3)
(cd pipeline && uv run python -I ../research/darkness-wide/fetch_aod.py $P 2012 2025)                # about 1 GB from LAADS; needs ~/.edl_token
(cd pipeline && uv run python -I ../research/darkness-wide/haze.py $W/wide-sky.json $P/cache/downloads/aerdb $W/haze-places.json)
(cd pipeline && uv run python -I ../research/darkness-wide/summary.py $W/haze-places.json ../research/generated/darkness-wide.json)
```

`fetch_aod.py` uses the pipeline's own token handling: the token is never printed, is sent only to LAADS, and redirects are refused.
