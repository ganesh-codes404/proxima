# Design system

Cosmos should feel like a planetarium crossed with an aerospace control room: deep space, fine lines, two calm accents, and the sky's own pictures doing the talking. The tokens live in [src/app.css](../src/app.css), and [tests/design-system.test.ts](../tests/design-system.test.ts) holds them in place. This is Phase 1 of the redesign, approved on 29 December 2026. The screens themselves are rebuilt in Phases 2 to 7 (see the end of this file).

## Colour

| Token | Value | For |
| --- | --- | --- |
| `--ground` | #070910 | The page: almost-black navy |
| `--raised` | #101522 | A surface: cards, panels |
| `--elevated` | #171e2d | A surface above a surface |
| `--line`, `--line-soft` | #232a3c, #171c29 | Fine borders and separators |
| `--text` | #f4f5ff | Main text |
| `--quiet` | #8991a8 | Secondary text. There is no third, dimmer text colour: it would fall below 4.5:1 on the raised surfaces |
| `--accent` | #8b9dff | Indigo: what can be pressed, and what is chosen. Text on it is `--ground` (7.9:1) |
| `--cyan` | #55d6d2 | What is good, checked or happening now |
| `--highlight` | #e7c7ff | Lilac, rare: the end of the big answer's fade |
| `--sodium` | #e5b36b | Amber, the one warm colour: cautions, "not checked" labels, and city light. Not in the brief; added so a caution never looks like decoration |
| `--glass`, `--glass-line` | navy at 66%, white at 9% | The bar of screens and buttons over pictures, blurred behind |

The sky's own colours (stars, twilight, the Milky Way, the Moon) and the Learn diagrams are drawings, not interface, and keep their own colours. Nothing glows.

### Light

Dark is the default and the night's own look. A light look is there for reading by day, chosen from the round button at the top right of every screen: Dark, Light, or Same as this phone (the default, which follows the device as it changes). The choice stays on the device under `cosmos:appearance`, and a few lines at the top of [src/app.html](../src/app.html) apply it before the page is drawn, so a light page never flashes dark.

| Token | Light value |
| --- | --- |
| `--ground`, `--raised`, `--elevated` | #f3f5fa, #ffffff, #e9ecf5 |
| `--line`, `--line-soft` | #d2d7e5, #e2e6ef |
| `--text`, `--quiet` | #0c0f1e, #4f566e |
| `--accent` | #3c4ed4, with white text on it |
| `--cyan`, `--highlight`, `--sodium` | #08746f, #7a3cb0, #8f5300: the same teal, lilac and amber, deepened until each reads at 4.5:1 or more on white |

Anything that pictures the night keeps the dark colours in either look, by carrying the class `stays-dark`: the sky panel, the Explore Milky Way picture, the close-up pages, the maps, the horizon strip, the timeline's bars, and the Learn drawings (on a light page they sit on a dark card). Inside it the tokens take their dark values again. [tests/theme.test.ts](../tests/theme.test.ts) checks that both looks keep every text colour readable and that the early script agrees with the app. In the phone app, the clock and battery at the top follow what lies under them: light over a picture of the sky or a dark page, dark over a light page.

Links inside sentences keep an underline, because indigo is only 2.3:1 against white text and colour alone would not tell them apart.

## Type

The device's own fonts: SF Pro and SF Mono on Apple devices, the nearest system faces elsewhere. No font file is downloaded or bundled; SF Pro's licence does not allow bundling it into a web page. The monospaced face is for measurements, times and positions (`.number`, `dd`, `.when`), so their digits line up.

1rem is the body size, 17 px, as on iOS. On iPhone and iPad it is the reader's own text size (Dynamic Type, through `font: -apple-system-body`), and everything set in rem follows it.

| Token | Points | Apple's style |
| --- | --- | --- |
| `--type-caption-2` | 11 | Caption 2 |
| `--type-caption-1` | 12 | Caption 1 |
| `--type-footnote` | 13 | Footnote |
| `--type-subhead` | 15 | Subheadline |
| `--type-callout` | 16 | Callout |
| `--type-body`, `--type-headline` | 17 | Body; Headline at weight 600 |
| `--type-title-3` | 20 | Title 3 |
| `--type-title-2` | 22 | Title 2 |
| `--type-title-1` | 28 | Title 1 |
| `--type-large-title` | 34 | Large Title |
| `--type-display` | 34 to 51 | A section's own headline, growing with the window |

Every component takes its sizes from these tokens; a test refuses any other rem size. The big answer (`.big`, see [BigAnswer.svelte](../src/lib/ui/BigAnswer.svelte)) is the exception by design: as wide as its column allows (see [fit.ts](../src/lib/ui/fit.ts)), bold, tightly spaced, rising once from its baseline.

## Space, corners and motion

- **Space:** a quarter-rem step, `--space-1` (0.25rem) to `--space-8` (4rem).
- **Corners:** three sizes, chosen by what a thing is, not applied to everything. `--radius-s` (8 px) for controls, chips, labels and inputs; `--radius-m` (14 px) for buttons and cards; `--radius-l` (28 px) for pictures, sheets and the bar of screens.
- **Motion:** one orchestrated moment per screen (the big answer's rise) and motion that answers a touch: buttons give way slightly when pressed, folded sections turn their chevron, the bar's lit panel slides with a slight spring. All of it stops for people who ask for less motion, and the bar loses its glass for people who ask for less transparency.

## The bar of screens

A floating glass bar along the bottom of phones, and a glass capsule along the top of wide screens. Its lit panel slides to the screen you are on. Pressing the screen you are already on takes you back to its top, as on iPhone, and in the app every press is felt.

| Screen | Address | Its question | Now | Rebuilt in |
| --- | --- | --- | --- | --- |
| Home | `/` | Is tonight worth it? | The date and the answer over tonight's sky, with one button into the full sky; the week's nights; why, in three readings; how many stars you could see from your start and in the darkest areas you can reach; what to look for; the next two events. Rise and set times, the rules and the credits fold away | Done (Phase 2), made simpler 30 December 2026 |
| Explore | `/explore` | What am I looking at? | Learn's five questions. Articles stay at `/learn/…`; close-ups at `/closer/…` light this screen | Phase 3 |
| Discover | `/discover` | Where should I go? | The answer and one question, where you start. Once it is chosen, the trip folds to one line ("From 2nd Block. The next 7 nights, by car, up to 3 hours."), and the darkest areas follow, each with its full plan folded. Your own spot, reading the map and the sources are rows at the end | Phase 4 |
| Planner | `/planner` | How will the night be? | Any spot in six states, found by name or coordinates, on any night: the answer, then the oversized amber asterisk (nobody has checked the spot), the best hours, and a timeline from sunset to sunrise. How dark it is, the land around, the Milky Way's heart and what to look for are rows that open; unchecked dark spots nearby follow | Phase 5, built December 2026 |
| Events | `/events` | What is worth waiting for? | The next event over its sky, what is worth a look this year, then the year as one row a month, naming its events; this month is open | Phase 6 |

The drawings follow the look of Apple's symbols but are Cosmos's own: Apple's symbols may only be used in native apps.

## Simple first

Each screen opens with its answer and one thing to do. What most people will not need is still there, one tap away, in a row that opens: `details.fold` in [src/app.css](../src/app.css), a name on the left and a chevron on the right, with an optional second line saying what is inside. The sky is a picture until it is opened: the time it shows and one "Explore the sky" button sit under it, and the turning arrows, where you are standing, holding the phone up and the time slider live in the full view.

## Rules that do not change with the look

- No sample or invented data anywhere. An empty screen says what is missing and what to do.
- What Cosmos cannot vouch for is always visible: the amber `.trust` label, restricted land, the draft notice. Only caveats fold away.
- Contrast of at least 4.5:1 for text on every surface, visible keyboard focus, and names for every control.
