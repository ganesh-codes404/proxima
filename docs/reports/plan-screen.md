# Phase 8 report: the Plan screen

28 December 2026. Built on the `planner` branch, committed locally. Nothing is deployed.

## What was built

- **Plan replaces Places,** at `/plan`, with a page for each place at `/plan/<id>`. The bar of screens says Plan.
- **Choices:**
  - the starting neighbourhood, from a searchable list, or "Use my location", which picks the nearest one on the device and drops the position;
  - when: tonight, tomorrow night, this weekend, the next 7 nights, or chosen dates;
  - travelling by car or two-wheeler;
  - the longest trip: 45 minutes, 1 hour 30 minutes, 3 hours, or 6 hours with a night's stay;
  - under "More choices": what to see (anything, the Moon and planets, or a meteor shower or eclipse in the dates), staying the night, and what matters most.
- **Results** in the three groups of decision D8. Each place shows:
  - its best night and hours;
  - the trip on clear roads;
  - the reasons to go;
  - what could make it worse;
  - a button to show it on the map.

  "Why not other places?" lists every place left out, with the reason. Scores and ranges stay under "Details".
- **The map:**
  - the darkness overlay;
  - the starting point;
  - a line for each travel time, labelled;
  - the places, numbered as in the list;
  - the chosen place's route, once the pipeline supplies routes.
- **Each place's page** keeps everything it had, and adds "Your trip":
  - the plan for the chosen start and dates, step by step;
  - "How it adds up", in sentences;
  - "Check live traffic in Google Maps", plus "Directions in Apple Maps" on Apple devices;
  - the Copernicus notice when a horizon was modelled.
- **Regions without starting neighbourhoods** (Hyderabad for now) keep the old list of places on the same screen.
- **A preview for development,** `/dev/plan`. It shows the screen with seven invented places, each named "(not a real place)", under a dashed banner. The starting neighbourhoods, travel-time lines and darkness map in it are real. It exists only while `npm run dev` runs.

## Privacy

- **The choices are kept in the address after the # sign,** which browsers never send to a server.
- **Only the starting neighbourhood's id is remembered** on the device. A test checks that no coordinates are stored.
- **"Use my location" asks once,** picks the nearest neighbourhood within 10 km and forgets the position.
- **Travel files load one 10 km group at a time,** as planned in [ARCHITECTURE.md](../ARCHITECTURE.md).
- **Weather is asked for every published place in the region,** as built in Phase 7.
- **The live-traffic links carry only the destination.** The maps app starts from wherever the person is:
  - Google's documentation says that with no origin, the directions start from the person's location;
  - Apple's unified links accept a destination alone.

## How it was checked

| Check | Result |
| --- | --- |
| App tests (`npm test`) | 791 passed in 19 files, 30 of them new in `tests/plan-screen.test.ts` |
| Type checks (`npm run check`) | 488 files, 0 errors, 0 warnings |
| Build and leak check (`npm run build`) | Passed. No unpublished destination, and none of 12 leads, is in the finished site. The dev pages and invented places are not in it. 13 MB |
| Chrome at 320, 390, 768 and 1280 pixels | Nothing scrolls sideways at any width, on `/plan` or the preview. Five invented places show in the preview, in their groups, with the map, lines, labels and route |
| Keyboard | Tab goes header, start, choices, results, then the map. Enter opens the neighbourhood list with focus on Close; Escape closes it and returns focus. Arrow keys move between options. The map's zoom buttons were given the app's violet focus outline |
| Accessibility tree | 128 lines on the Plan screen and 88 on a trip page. No control without a name. The headings, groups, pressed state of "Show on the map" and the list labels are all exposed |
| Words | A test renders the results and the trip plan and finds none of the planner's technical words outside "Details". Another reads the screens' own text |
| iPhone simulator, iPhone 18 Pro | The app built, installed and opened with Plan in the bar of screens. The Plan screen and a trip page were checked in the simulator's Safari: map, overlay, lines and labels, choices and the trip plan |
| `/plan` with real data | "Choose where you start" before a start. "Use my location" picked Kodihalli. Bengaluru says "No checked places near Bengaluru yet", with the call-ahead tips. A position far away gets the 10 km message. Searching "white" finds Whitefield. Hyderabad shows the place list, and a draft's page explains why it has no trip plan |

## Deviations

- **The simulator check of the Plan screen was in Safari, not the app.** Taps cannot be scripted here: macOS UI scripting is off and `simctl` has no tap command. The app was built and launched, and the Plan screen was checked in the simulator's Safari. Safari runs the same pages, but in the browser, not inside the app.
- **No screen reader was run by a person.** The check used the accessibility tree and the keyboard. A VoiceOver pass by a person is still worth doing.
- **No real place can be planned yet.** Bengaluru has no published destination, and the travel files' `destinations` are empty until Phase 9. Results, numbered places, trip plans and routes were checked only with invented places. The format the pipeline must write is fixed in [decisions.md](../decisions.md).
- **The lines are solid, not dashed.** Dashes broke up along the jagged edges of the reachable areas in the simulator. The lines are now told apart by width and brightness, drawn simpler (to within about 400 m), and labelled at the top of their area.
  - On a short, wide map the region's box stops the map zooming out far enough to show the whole 3-hour line. Its label then moves down to the highest part still in view.

## Sources

- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started): directions with a destination only, and the `two-wheeler` travel mode.
- [Apple unified Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls): `directions` with `destination` and `mode`. The modes are driving, walking, transit and cycling.
