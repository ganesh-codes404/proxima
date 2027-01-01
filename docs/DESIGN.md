# Design system

Cosmos should feel like opening a travel guide to the night sky, not a scientific instrument: deep navy, real photographs of real places, the real sky over your town, and plain words. The tokens live in [src/app.css](../src/app.css), and [tests/design-system.test.ts](../tests/design-system.test.ts) and [tests/theme.test.ts](../tests/theme.test.ts) hold them in place. This replaces the planetarium-and-control-room design of 29 December 2026; the owner asked for a complete overhaul of the frontend on 30 December 2026, from a brief asking for Airbnb's discovery, Apple's simplicity and Spotify's personalisation (see [decisions.md](decisions.md)).

## Principles

- **The real thing is the picture.** Home opens on tonight's real sky over the person's town. Places are shown by photographs people took near them, credited, with how far away each was taken. Events are shown by photographs of that kind of sight, which say they are not of this event. No picture stands in for something it is not.
- **Words first, numbers on request.** A beginner reads sentences: "The Milky Way, faintly", "Worth it from 9:40 pm", "About 7 to 8 in 10 of the stars a truly dark sky shows". The Bortle class, Moon percentages, cloud percentages, darkness times and coordinates live in a section called **For the curious** on every page that has them, and only there are numbers set in the monospaced face.
- **The serif names places and moments.** Instrument Serif carries headings, place names, event names and dates in a date block. It never sets a button, a label or a sentence.
- **What Cosmos cannot vouch for is always visible.** Every card says "Not checked by Cosmos", every list says so once at the top, and a place's page opens its body with "Nobody has checked this place", before anything that folds. A plan carries the same line among its cautions.
- **One moment of motion per screen**, plus motion that answers a touch: the headline rises over the sky on Home, photographs settle in, buttons give way slightly when pressed, folded sections turn their chevron, the tab bar's lit panel slides. All of it stops for people who ask for less motion.

## Colour

| Token | Value | For |
| --- | --- | --- |
| `--ground` | #080d18 | Night: the page. Deep navy, never black |
| `--raised` | #111b2c | Deep: cards and sheets |
| `--elevated` | #18263b | Dusk: a surface above a surface |
| `--line`, `--line-soft` | #26354d, #1a2639 | Fine borders and separators |
| `--text` | #e9edf5 | Starlight: main text, 13:1 or more on every surface |
| `--quiet` | #95a3bc | Haze: secondary text, 6:1 or more on every surface |
| `--accent` | #a9c7ff | Moonlight: what can be pressed, and what is chosen. Text on it is `--ground` (11.4:1) |
| `--good` (`--cyan`) | #8fd8c6 | A night worth going out for |
| `--maybe` | #c8d2e4 | A maybe |
| `--sodium` | #e8b36a | Amber, the one warm colour: "not checked", cautions and town light |

The only gradients are inside pictures: the real twilight in the sky, and the soft fade under a photograph's words. Frosted glass is kept for the tab bar and for small controls over photographs.

### Light

Dark is the default and the night's own look. A light look is there for planning by day, chosen from the round button at the top right of every screen: Dark, Light, or Same as this phone. The choice stays on the device under `cosmos:appearance`, and a few lines at the top of [src/app.html](../src/app.html) apply it before the page is drawn.

| Token | Light value |
| --- | --- |
| `--ground`, `--raised`, `--elevated` | #f2f4f8, #ffffff, #e7ecf4 |
| `--line`, `--line-soft` | #d3dae6, #e3e8f0 |
| `--text`, `--quiet` | #0b1324, #4b586f |
| `--accent` | #2a56b0, with white text on it |
| `--good`, `--sodium` | #0c6d5c, #8a5200 |

Anything that pictures the night keeps the dark colours in either look, by carrying the class `stays-dark`: the sky panel, photographs of places and events, the horizon strip and the timeline's bars. Maps are the other way round: light street maps in either look, carrying `stays-light`, so their zoom buttons, pins and the Town light switch take the light colours.

## Type

| Face | Role |
| --- | --- |
| Instrument Serif 400 | Headings (`h1`, `h2`, `.serif`), place and event names, the wordmark, day numbers |
| Inter, variable | Everything a person reads and presses. Lined-up digits (`.tabular`) for times in sentences |
| IBM Plex Mono 400 and 500 | Numbers for the curious (`.tech`, `.number`), the timeline's hours and the horizon's degrees |

All three are bundled in `static/fonts` (SIL Open Font Licence, kept in [licences](licences)), so no font is fetched from another site. 1rem is the body size, 17 px, as on iOS, and on iPhone and iPad it follows the reader's own text size.

| Token | Size | For |
| --- | --- | --- |
| `--type-caption-2` to `--type-large-title` | 11 to 34 pt | Apple's text styles, as before, for all sans text |
| `--type-serif-card` | 26 pt | A place or event on a card |
| `--type-serif-section` | 30 to 40 pt | A section's heading |
| `--type-serif-title` | 40 to 64 pt | A page's own name |
| `--type-serif-hero` | 48 to 92 pt | Home's headline |

## Space, corners and layout

- **Space:** a quarter-rem step, `--space-1` (0.25rem) to `--space-8` (4rem). `--gutter` is the page's side margin, 1.25rem on phones and 2rem on wide screens. `--page` (76rem) is the widest a page runs, `--measure` (40rem) the widest a column of reading runs. Text is left-aligned everywhere.
- **Corners, by what a thing is:** `--radius-s` (10 px) for controls, labels and thumbnails; `--radius-m` (16 px) for cards and buttons; `--radius-l` (24 px) for large photographs, sheets and the tab bar; chips and the search field are fully round.
- **Rails:** a row of cards that runs past the edge of a phone and snaps into place (`.rail`). On wide screens the five ways in on Home become one row.

## The four tabs

A floating glass bar along the bottom of phones, and a glass capsule in the header on wide screens. Pressing the tab you are on takes you back to its top.

| Tab | Address | Holds |
| --- | --- | --- |
| Home | `/`, `/events`, `/event#id=…` | The real sky over the town on the night chosen (Tonight, Tomorrow, This weekend), the headline, a search for any place, the answer for that night, what to look for, how many stars, five ways in by what people want to see, dark places nearby, and coming events. Events and each event's page belong here |
| Explore | `/explore`, `/place#…`, `/discover` | Every dark place Cosmos found in the six states, as photographs and on a map with the 2025 glow of town light, with filters in everyday words (Nearby, Weekend getaway, Dark skies, Easy to reach, Best views, Great for beginners). A place's page, and the drive-time planner for Bengaluru and Hyderabad, belong here |
| Plans | `/plans`, `/plans/new#…`, `/plans/view#id=…` | Nights out the person planned. A plan is made in seven steps on one page: where, which night, will the sky be good, when to look up, getting there, the plan, save it |
| Saved | `/saved` | Saved places and events, the next plan, and places looked at lately |

Choices and places live in the address after "#", which browsers never send to any host. Everything kept (saved items, plans, places looked at) stays on the device, in the browser's storage.

The Learn articles (`/learn/…`) and the close-ups (`/closer/…`) still work at their addresses, outside the four tabs. The old Planner address sends its links to the place page, which runs the same night report.

## Photographs

- **Places:** `npm run place-photos` ([scripts/build-place-photos.mjs](../scripts/build-place-photos.mjs)) asks Wikimedia Commons for geotagged photographs within 6 km of each place, keeps only open licences that allow reuse with credit (CC BY, CC BY-SA, CC0, public domain), leaves out pictures of living things, maps, rooms, people and vehicles, and saves small copies in `static/photos`. A person then looks over the picks: titles turned down are listed in `scripts/place-photos-rejects.json` and never picked again, and a place left without a good photo shows "No photo of this place yet" rather than a borrowed view. Each photo keeps its author, licence, year and distance, and the place's page shows them.
- **Kinds of sight:** `npm run sky-photos` ([scripts/build-sky-photos.mjs](../scripts/build-sky-photos.mjs)) downloads seven photographs chosen by hand from NASA's image library (public domain) and Wikimedia Commons (CC BY 4.0), each with a caption saying what it shows.

## Maps

Every map (Explore, the Places map, the Plan map and the developer's darkness map) is a light street map in the familiar colours of everyday map apps, the same in the dark and the light look, drawn from Cosmos's own short list of layers ([src/lib/map/style.ts](../src/lib/map/style.ts), `MAP`):

| Colour | Value | For |
| --- | --- | --- |
| Land, towns | #f1f3f4, #e8eaed | The ground, and built-up areas a shade darker |
| Woods, parks | #d4ead0, #c6e6c1 | Forest, and protected land |
| Water | #aadaff | Sea, lakes and rivers, with the seas named in blue italics |
| Highways | #fde293 with a #eab94e edge | Motorways and trunk roads |
| Roads | #ffffff with a #d5d8dc edge | Every other road |
| Names | #202124, #3c4043, #5f6368 on a white halo | Cities, towns, villages |

Over it, places are round dots with a white edge, a deeper blue the darker their sky, and the starting point is a ring. Zoom buttons and the Town light switch are white, lifted off the map by a shadow. On the Plan map the drive-time lines are dark with a white edge and the chosen route is blue.

The glow of town light is the 2025 sky glow. Its pictures and the regions' overlay tiles keep their navy-to-white ramp in their bytes; as each loads, [src/lib/map/repaint.ts](../src/lib/map/repaint.ts) swaps its palette for `GLOW_ON_MAP` ([src/lib/map/glow.ts](../src/lib/map/glow.ts)), leaving every pixel as it was. The countryside, below about half a natural sky's light, is left clear; then the glow warms from pale yellow through amber to deep orange-brown, darker and less see-through as town light grows. Every legend draws the same colours over the same land (`glowLegend`).

Explore's map covers the six states. No rectangle that holds Tamil Nadu's coast can leave out northern Sri Lanka, so `exploreStyle` draws one shape over Sri Lanka in the colour of the sea, above everything: no border, name or glow of another country ever shows. Every other neighbour lies outside its bounds. No layer draws a border: land cover, parks and towns are filled shapes only, and the only names are of cities, towns, villages and seas ([tests/map.test.ts](../tests/map.test.ts)). The glow is switched on and off with "Town light".

## Rules that do not change with the look

- No sample or invented data anywhere. An empty screen says what is missing and what to do.
- Contrast of at least 4.5:1 for text on every surface, visible keyboard focus, a "Skip to content" link, and names for every control.
- Links inside sentences keep an underline.
