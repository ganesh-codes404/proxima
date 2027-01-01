# Cosmos

Is tonight worth it, and where should I go? Cosmos helps ordinary people in India enjoy the night sky.

This is a private project in early development. It is a website and an iPhone app built from the same code, organised as four tabs. **Home** opens on tonight's real sky over the person's town, with a search for any place and a choice of Tonight, Tomorrow or This weekend; then the answer for that night in plain words, what to look for, how many stars you could see from your starting neighbourhood and the darkest areas you can reach, five ways in by what people want to see (dark skies, meteor showers, the Moon, planets, the Milky Way), dark places nearby and the coming events, each with its own page saying what is happening, when, where to go and how hard it is to see. **Explore** shows every dark place Cosmos found in Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala as photographs and on a map with the 2025 glow of town light, with filters in everyday words; each place has a page with its photographs (from Wikimedia Commons, credited), how dark it is in words, the chosen night hour by hour, the next two weeks, how to get there, and a section for the curious with the Bortle class and the numbers. Nobody has checked any place yet, and every card and page says so first. **Plans** turns a place and a night into a plan, kept on the device. **Saved** keeps places and events. The drive-time planner for Bengaluru (72 starting neighbourhoods) and Hyderabad (62) stays at `/discover`, linked from Explore. Twelve Bengaluru leads wait for [phone calls](docs/reviews/bengaluru.md), and Hyderabad's nine drafts wait for a [second review](docs/reviews/hyderabad.md). The design system (colours, the three typefaces, spacing, corners, the four tabs, photographs) is described in [DESIGN.md](docs/DESIGN.md).

## Run it

You need Node 22.17 or newer.

```sh
npm install
npm run dev       # the site on http://localhost:5173, plus the weather service. Shows draft places,
                  # and /dev/plan previews Discover with invented places
npm run place-status   # what each destination still needs before it may be published
npm run place-photos   # photographs of places from Wikimedia Commons, slowly; look over the picks afterwards
npm run sky-photos     # the seven hand-chosen photographs of kinds of sight
npm test          # all tests, offline
npm run check     # type checks
npm run build     # static site in build/, refused if a draft place is in it
npm run preview   # builds, then serves the finished site and weather on http://localhost:8787
```

The offline pipeline makes each region's travel, darkness and horizon data, the darkest areas within reach of each starting neighbourhood, and the review sheets for calling its leads and looking over its areas. It needs [uv](https://docs.astral.sh/uv/), [Colima](https://github.com/abiosoft/colima), the Docker command-line tool, osmium-tool and pmtiles, all free from Homebrew. The change in satellite light since 2014 also needs a free NASA Earthdata token in `~/.edl_token`, from an account that has signed in once at the LAADS website. The horizon step downloads Copernicus elevation tiles with no account: 1.4 GB for Bengaluru. Downloads stay in `pipeline/cache`. The pipeline never runs in the app. While `npm run dev` runs, the developer map at `/dev/map` shows Bengaluru's darkness overlay.

```sh
npm run pipeline-test                                   # its tests, offline, in seconds
colima start                                            # then, to make the data again:
cd pipeline && uv run python -m cosmos_pipeline bengaluru all
```

After the `areas` step, `npm run weather-points` lists the areas for the weather service. After publishing a destination, `npm run published-places`, then the pipeline's `destinations` step, give it darkness, a horizon and trips: see [docs/place-checks.md](docs/place-checks.md). The `skycheck` step and `npm run darkness-check` set the darkness model against Globe at Night observations: see [the comparison](docs/reports/darkness-comparison.md).

## Put it on an iPhone

You need a Mac with [Xcode](https://apps.apple.com/app/xcode/id497799835), which is free and large, Node 24 or newer, and an ordinary Apple Account. No paid developer account is needed.

1. Install Xcode, open it once, and let it add iOS support. In Xcode's Settings, under Accounts, sign in with your Apple Account.
2. On the iPhone, turn on Developer Mode in Settings, Privacy & Security. Connect it to the Mac with a cable and tap Trust.
3. Run `npm run iphone`. It builds Cosmos, copies it into the app and opens Xcode.
4. In Xcode, choose the App project, then the App target, then Signing & Capabilities. Tick "Automatically manage signing" and pick your name as the team. If Xcode says the identifier is taken, change `app.cosmos.stargazing` to something of your own.
5. Choose your iPhone at the top and press the play button. The first time, the phone asks you to trust yourself in Settings, General, VPN & Device Management.

To try the app without an iPhone, pick a simulated one at the top of Xcode's window instead and press play. It needs no Apple Account. It cannot feel movement, so "Hold up to the sky" only works on a real phone.

With a free account the app stops opening after 7 days. Press play in Xcode again to renew it.

Both the site and the app's drawings run entirely on your device. Two things go online: the weather service asks Open-Meteo for forecasts, and the maps load roads and names from OpenFreeMap. "Check live traffic" opens Google Maps or Apple Maps with only the destination. No account or key is needed.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/routes` | Pages only. They never call outside services |
| `src/lib/core` | Shared data formats, what counts as a night, location rounding |
| `src/lib/sky` | Moon, planets, darkness, events, and which way each world is turned. The only code that uses astronomy-engine |
| `src/lib/weather` | Asks the weather service for a forecast. In the phone app, does its job on the phone |
| `src/lib/draw` | Draws the sky, the Moon and the planets on the graphics chip |
| `src/lib/closer` | The worlds you can see up close, and what is said about them |
| `src/lib/verdict` | Worth it, maybe or skip, for nights and for events. See [docs/verdict.md](docs/verdict.md) |
| `src/lib/coming-up` | The next 12 months, how often skies are clear, and what that screen says |
| `src/lib/learn` | The five questions and the frame around each answer |
| `src/lib/tonight` | What to look for, and everything the screen says |
| `src/lib/ui` | The sky panel, time slider, town picker, place and event cards, the search, the Explore map, and the Discover screen's parts |
| `src/lib/places` | Every place Explore shows, their photographs, filters, and reading a place from an address |
| `src/lib/keep` | Saved places and events, plans and places looked at lately, all kept on the device |
| `src/lib/plans`, `src/lib/events` | A plan's timed steps from the night report; how hard an event is to see and where to go for it |
| `src/lib/destinations` | Rules that decide whether a destination may be shown, what one still needs before publishing, and the check that keeps unpublished ones and leads out of the build |
| `src/lib/regions` | Stargazing regions: the rules each must pass, which region a town or position uses, and reading their travel files |
| `src/lib/planner` | The trip planner: darkness, weather, travel, horizon and events for each place and night, ranked with ranges, with an itinerary in plain words. Pure functions, shown by the Discover screen, and the comparison of its darkness model with what people saw. See [PLANNING_ENGINE.md](docs/PLANNING_ENGINE.md) |
| `src/lib/plan` | The Discover screen's choices (kept in the address after the # sign), its words, the live-traffic links and how its data is gathered for the planner |
| `src/lib/places` | What a place's page says about a destination, and how near it is |
| `src/lib/map` | The map's area, style, provider and town light |
| `src/lib/server` | Keeps candidates and drafts out of the finished site |
| `src/content` | Stars, star patterns, star counts for the planner (`npm run star-counts`), each published destination's and dark area's weather square (`npm run weather-points`), towns, how often skies are clear, meteor showers, town light, regions and destinations (`destinations/`, one file per region) |
| `src/content/regions` | Each region's data made by the pipeline: starting neighbourhoods, map area, reachable areas, closures, darkness with its overlay and grid, the darkest areas within reach, horizons, with `provenance.json`. Never edited by hand |
| `src/content/art` | NASA's Milky Way and Moon, planet maps and 8,874 stars, made small by `npm run sky-art` |
| `ios` | The iPhone app around the same screens. `npm run iphone` refreshes it |
| `worker` | The weather service: forecasts for a town's 10 km square, or for published destinations by id, many in one Open-Meteo request. Saves them for three hours and stays under the free limit |
| `research` | Unconfirmed place leads, and travel times, darkness, horizons, the protected-area screen and map candidates for them in `research/generated`, never shown in the app |
| `pipeline` | Offline Python that makes each region's data from OpenStreetMap with Valhalla, the Global Human Settlement Layer, the 2015 light-pollution atlas raised to 2025 by NASA's night lights, and Copernicus elevation. Each region has a settings file in `pipeline/regions/`. See the [Phase 2](docs/reports/bengaluru-travel.md), [Phase 3](docs/reports/bengaluru-darkness.md), [Phase 4](docs/reports/bengaluru-horizon.md), [Phase 5](docs/reports/bengaluru-leads.md) and [Phase 10](docs/reports/hyderabad-region.md) reports |
| `tests/fixtures` | Reference data from NASA JPL and others, and an invented region with invented places for testing the planner |

## Rules that matter most

1. Never show invented data. If something is unknown, say so.
2. Never publish a destination without confirmed night access. See [docs/place-checks.md](docs/place-checks.md).
3. Never send a precise location anywhere. Weather requests only accept a `RoundedPoint`.
4. Every calculated value names its source and date. Every region's map stays wholly inside India.

Background: [decisions](docs/decisions.md) and [data sources](docs/data-sources.md). Where Cosmos is going: [architecture](docs/ARCHITECTURE.md) and [roadmap](docs/ROADMAP.md).
