# Cosmos

Is tonight worth it, and where should I go? Cosmos helps ordinary people in India enjoy the night sky.

This is a private project in early development. It has one screen, Tonight: the real sky over your Indian town, a cloud forecast, a verdict with reasons, and what to look for. It has no stargazing places yet.

## Run it

You need Node 22.17 or newer.

```sh
npm install
npm run dev       # the site on http://localhost:5173, plus the weather service
npm test          # all tests, offline
npm run check     # type checks
npm run build     # static site in build/
npm run preview   # builds, then serves the finished site and weather on http://localhost:8787
```

Both run entirely on your computer. Only the weather service goes online, to ask Open-Meteo for forecasts. No account or key is needed.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/routes` | Pages only. They never call outside services |
| `src/lib/core` | Shared data formats, what counts as a night, location rounding |
| `src/lib/sky` | Moon, planets, darkness and events. The only code that uses astronomy-engine |
| `src/lib/weather` | Asks the weather service for a forecast |
| `src/lib/verdict` | Worth it, maybe or skip. See [docs/verdict.md](docs/verdict.md) |
| `src/lib/tonight` | What to look for, and everything the screen says |
| `src/lib/ui` | The sky panel, time slider and town picker |
| `src/lib/places` | Rules that decide whether a place may be shown |
| `src/content` | Stars, star patterns, towns, meteor showers and places |
| `worker` | The weather service: saves forecasts for three hours and stays under the free limit |
| `research` | Unconfirmed place leads, never shown in the app |
| `tests/fixtures` | Reference data from NASA JPL and others |

## Rules that matter most

1. Never show invented data. If something is unknown, say so.
2. Never publish a place without confirmed night access. See [docs/place-checks.md](docs/place-checks.md).
3. Never send a precise location anywhere. Weather requests only accept a `RoundedPoint`.

Background: [decisions](docs/decisions.md) and [data sources](docs/data-sources.md).
