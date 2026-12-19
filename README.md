# Cosmos

Is tonight worth it, and where should I go? Cosmos helps ordinary people in India enjoy the night sky.

This is a private project in early development. It currently shows tonight's Moon and darkness times for Hyderabad and Bengaluru. It does not know about clouds, and it has no stargazing places yet.

## Run it

You need Node 22.17 or newer.

```sh
npm install
npm run dev       # opens a local development site
npm test          # all tests, offline
npm run check     # type checks
npm run build     # static site in build/
npm run preview   # serves build/ locally
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/routes` | Pages only. They never call outside services |
| `src/lib/core` | Shared data formats, what counts as a night, location rounding |
| `src/lib/sky` | Moon, planets, darkness and events. The only code that uses astronomy-engine |
| `src/lib/places` | Rules that decide whether a place may be shown |
| `src/content` | Reviewed cities, meteor showers and places |
| `research` | Unconfirmed place leads, never shown in the app |
| `tests/fixtures` | Reference data from NASA JPL and others |

## Rules that matter most

1. Never show invented data. If something is unknown, say so.
2. Never publish a place without confirmed night access. See [docs/place-checks.md](docs/place-checks.md).
3. Never send a precise location anywhere. Weather requests only accept a `RoundedPoint`.

Background: [decisions](docs/decisions.md) and [data sources](docs/data-sources.md).
