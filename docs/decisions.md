# Decisions

Newest first. Add an entry when a choice would surprise someone reading the code.

## December 2026, a new frontend: discovery first

**The screens now read the new backend** (the owner's request of 30 December 2026: "combine the frontend and new backend"). The usual odds of a clear night everywhere come from 2017 to 2025 by the day (`clear-odds.json`), through the same `clearPct`. Home, each place, each plan and each event say the chance of a clear evening, or of clear hours before dawn when those are much likelier, as "8 in 10": from the four weather models up to a week ahead, with how often such a call was right in 2025 and a warning when the models disagree; then from ECMWF's ensembles (`/api/outlook`, worked out on the phone in the app); then how often that date is clear. It never says a night will be clear. Each place shows its best nights in the next three months (little Moon, likeliest clear), and places to eat, stay and how good the ground is for a tent, after the file's own "Nobody has checked these". The town picker lists the 63 major cities. Darkness from people stays off: it needs a pipeline run and the owner's decision.

**The frontend was rebuilt as a travel guide to the night sky** (the owner's brief of 30 December 2026: "Make stargazing feel as accessible and exciting as discovering a new travel destination", with "Airbnb's discovery + Apple's simplicity + Spotify's personalisation", then "Real photos of the places … I need a complete overhaul of frontend"). The engines did not change: the verdict, the sky, the night report, the planner, the weather service and every safety rule are the same code. What changed is every screen, the design system ([DESIGN.md](DESIGN.md)) and how the screens are organised.

**Four tabs: Home, Explore, Plans, Saved.** The brief asked for four and no separate tabs for events, weather or light pollution. Events now live under Home (a section on Home, `/events`, and a page for each event); the Planner's report for any spot became each place's page (`/place#…`), reached from Explore, search, events and plans; Discover's drive-time planner for Bengaluru and Hyderabad stays at `/discover`, linked from Explore. The Learn articles and the close-ups still work at their addresses, outside the tabs. The old `/planner` address forwards its links to the place page.

**Plans and saved places stay on the device.** There are still no accounts (D-decisions of 27 December). A plan is the place, the night, the verdict Cosmos gave when it was made (and the page says so, with a link to the latest), timed steps from the night report, and the cautions. Travel time is never invented: a plan says when to arrive and opens the person's own maps app for the drive. A plan can go into the person's calendar as a file made on the device.

**Real photographs of places, from Wikimedia Commons, looked over by a person.** Nobody has checked any place, so there is no photograph from a visit. Commons holds photographs people took near many of them, under open licences. A script keeps only licences that allow reuse with credit, leaves out pictures of living things, maps, rooms, people and vehicles, and keeps photos within 6 km. A person then looked at every pick on 30 December 2026 and turned down about 40 (monkeys, a snake, flowers, trains, a phone junction box, temples' doorways, views from aeroplanes, a health centre), listed in `scripts/place-photos-rejects.json`. 43 of the 217 places have a photograph, 76 photographs in all; the rest say "No photo of this place yet" rather than borrow a view. Each photograph shows its author, licence, year and how far from the place it was taken, and the photos are saved with the app, so it never contacts Commons. Photographs of kinds of sight (Milky Way, meteors, Moon, planets, eclipses) are seven chosen by hand from NASA (public domain) and Commons (CC BY 4.0), and say they show such a sight, not this one.

**The three typefaces of the brief are bundled, reversing the device-fonts decision of 29 December.** Instrument Serif for headings and names, Inter for reading, IBM Plex Mono for numbers for the curious, about 190 KB, SIL Open Font Licence. They are served from the app itself, so no font host learns anything. Text still follows the reader's chosen size on iPhone.

**Numbers for the curious, words for everyone.** Every page that has technical numbers keeps them in a section called "For the curious": the Bortle class, sky brightness in magnitudes per square arcsecond, Moon percentages, cloud percentages, astronomical darkness, coordinates and the horizon. The Bortle class is new. It is estimated from the modelled sky brightness overhead with the usual table of sky-quality readings, and the page says the scale is judged by eye, so it is a guide. A test holds technical words out of everything else a beginner reads.

**Explore's filters say their rule.** Nearby is within 120 km in a straight line; Weekend getaway 120 to 400 km; Dark skies is dark enough for the Milky Way on a moonless night; Easy to reach is a proper road within 500 m on the map and no restricted land nearby; Best views is low land all round and open to the south; Great for beginners is within 150 km, easy to reach and dark. "Recommended" orders by darkness and distance, with 150 km counting as one step of darkness, and a photographed place a little ahead of an equal one; it is an order, never a score shown to anyone. Distances are in a straight line and say so.

**Maps are light street maps in everyday colours, in either look** (the owner's request of 30 December 2026: "Change the map currently being used to a more generic google map style"). The tiles stay OpenFreeMap's, with no key or account; only Cosmos's own layers changed: pale grey land, green woods and protected land, blue water, yellow highways, white roads, dark grey names, and sea names, with still no layer that can draw a border. The glow of town light was navy to white, which vanishes or smothers a light map, so its palette PNGs are repainted as they load: clear over the countryside, then pale yellow to deep orange-brown. MapLibre's raster brightness, contrast and saturation settings could not do it, because they change every shade by the same straight-line rule and so cannot leave faint light clear while turning town light amber. The pictures and the pipeline's overlays are unchanged.

**Explore's map covers Sri Lanka in the colour of the sea.** Cosmos's maps never show a national border. The six states run from Kanyakumari to northern Maharashtra, and any rectangle holding Tamil Nadu's coast also holds northern Sri Lanka. So one shape over Sri Lanka, with sea all round it and no Indian land inside, is drawn above everything in the sea's colour; every other neighbour lies outside the map's bounds. `INDIA_ONLY` is unchanged; the Explore map has its own bounds and test.

**Home keeps how many stars you could see tonight, and leads with dark places someone has photographed.** The sky panel is Home's hero, with the brief's headline over it; the Tonight, Tomorrow and This weekend choice changes the sky and the answer together.

## December 2026, surer forecasts and new data behind the screens

The owner's request of 30 December 2026 asked the app to be confident and back it with the latest data: "need to increase the confidence level of predicited weather/lighting", "use the latest 2025/2026 datasets", population as a cause of light, the major cities of the six states, places to eat and sleep with a campability score, and confidence "for upto 2 months". The owner then asked for the backend only ("don't touch the frontend yet"), so everything below is new files, functions and services that no screen reads yet. The screens switch, with their credits and words, in the frontend round.

**Cloud is now the mean of four models, not one.** Checked against NASA's satellite record over 2025 at 51 squares of the six states, Open-Meteo's best match, ECMWF, GFS and JMA each beat the usual weather, and their mean beat every one of them at every lead from tonight to a week ahead (Brier skill 0.30 tonight, 0.11 a week out; the best single model 0.24 and 0.09). When the mean said clear, it was clear 85% of the time tonight and 80% a week out, against 75% for the usual odds alone. The Worker asks for all four in one request and keeps the spread between them. How a forecast becomes odds is fitted on those nights (`src/content/forecast-skill.json`, `forecastClearPct`), so "8 in 10" means it was clear about 8 times in 10 when the forecast looked like that. [Report](reports/forecast-confidence.md).

**Beyond a week, the honest answer is mostly the usual weather.** The new outlook (`/api/outlook`, `worker/outlook.ts`) gives every night up to 92 days ahead from ECMWF's 15-day ensemble, its 46-day EC46 and its seasonal SEAS5, each 51 runs, all open since October 2025. No model knows whether one night two months away will be clear, so beyond 15 days a forecast moves the usual odds a tenth of the way at most, and SEAS5 a thirtieth. Confidence two months ahead comes from knowing the season well, not from a forecast. Each night says which forecast it rests on.

**The usual odds come from 2017 to 2025, by the day, not 2021 to 2025 by the month** (`src/content/clear-odds.json`). NASA POWER's hourly cloud steps in 2017, when Meteosat-8 replaced Meteosat-7 over the Indian Ocean: at one square clear nights jump from about 30% to 50%. So earlier years are left out, and the nine years left are read in a 31-day window around each date. On held-out years this beat the monthly 2021 to 2025 table (Brier 0.143 against 0.148).

**Darkness from people as well as satellite light, built but not switched on** (`pipeline/cosmos_pipeline/peopleglow.py`). It uses Black Marble 2025 light plus a share for WorldPop's 2026 people, spread by Simoneau's published haze-dependent PSFs, with nothing from 2014. It ranks Globe at Night places a little better than the 2025 sky glow (gain +0.08, not proven at 95%) and puts the best spots about 1.6 times brighter. Switching it on changes every darkness caption, so it waits for the frontend round. [Report](reports/darkness-people.md).

**Places to eat and sleep are what OpenStreetMap shows, and campability judges the ground, never permission** (`src/content/states/comforts.json`). Up to three of each within 20 km for food and 40 km for a bed, from 37,278 food places and 18,760 beds. The score out of 10 weighs a way in, distance from restricted land, a camp site nearby, toilets and water, and a bed to fall back on, and it is multiplied by how much ground within 150 m is flatter than 10 degrees, so a steep summit scores near zero. Every place carries the same "Nobody has checked these" sentence, which may never be folded away.

**63 major cities, from GeoNames, with their current names** (`src/content/major-cities.json`), for example Chhatrapati Sambhajinagar, formerly Aurangabad. Only Bengaluru and Hyderabad have travel times; the others need Valhalla runs not yet done.

## December 2026, the 8K Milky Way

**The sky now draws NASA's 8K Milky Way when the view can show it** (the owner's request of 30 December 2026: "build the 8K Milky Way into the background"). The 4K picture, 652 pixels for each radian of sky, was stretched to about 1,100 phone pixels in the full-screen sky, and to five times that when zoomed in, so its stars and dust lanes went soft. The 8K holds 1,304 for each radian. On Home's small sky a phone shows about 690, which the 4K already fills, so the 8K is fetched only once the view needs more than the 4K holds: the full-screen sky or a zoom on a phone, or a screen of twice the usual sharpness. Both pictures, and the picture of its heart on Explore, are now made from NASA's 8K file. Each 4K pixel is the light of four 8K pixels, so the glow looks as it did. The drawing picks its blur from the picture's size and its detail from what each screen pixel covers, so the 8K does not shimmer when drawn smaller than itself.

**What it costs.** 6.2 MB more in the app and on the web site, fetched on the web only by someone who opens the full sky. It is saved at quality 64: its fine grain is unresolved stars, and side by side at full size 64 looks the same as 80, which is 2.2 MB more. On the graphics chip it takes about 170 MB, against 43 MB for the 4K, which it replaces. Older phones may not have that room, and Safari does not say how much memory a device has. So the 4K stays wherever the chip is smaller than 8,192 pixels, the device reports under 4 GB or asks to save data, or the 8K failed before. Cosmos notes "trying" on the device just before the 8K goes onto the chip and clears it three seconds after: if the phone closes the page for using too much memory, the note is still there next time, and that device keeps the 4K.

## December 2026, a simpler front

**Each screen now shows its answer and one thing to do, and folds the rest** (the owner's request of 30 December 2026: "there is so much info that will scare away the user … it should be simple"). Nothing was taken out of Cosmos: rise and set times, the rating rules, the hour-by-hour steps, the land around, method notes and credits are each one tap away, in a row that opens. What keeps people safe is never folded: "Nobody has checked this spot", "Not confirmed", restricted land, permits, and the "not checked" label on every area stay open, before anything that folds, and a test holds them there. The sky's controls moved into its full view. Home lost three things outright: the title "The night is yours." (a third headline over the answer), the Milky Way picture (Learn and Events still show it) and the third coming event. Credits for the darkness models, the weather and the maps now sit in a "Where this comes from" row on the page that uses them, rather than in open paragraphs.

## December 2026, a light look

**Cosmos now has a light look as well as the dark one** (the owner's request of 30 December 2026: "add a dark and light mode"). Until a person chooses, Cosmos follows the device's own setting. The menu recommends dark outside at night, because a bright screen undoes the eyes' adjustment to the dark. Light is for planning by day. Pictures of the night stay dark in either look: a white sky would be wrong. The iPhone app no longer forces the dark appearance, so "Same as this phone" works, and it adds one small dependency, Capacitor's own status-bar plugin (MIT), to keep the clock readable over light pages and over the sky. How it is built is in [DESIGN.md](DESIGN.md).

## December 2026, darkness as a range of two models

**Town light is now a range between two models** (the owner's decision of 30 December 2026: "yes, build the range into the Planner"). One end is the 2025 sky glow. The other is Hotham's rule (Hotham 2026, CC BY 4.0), run by Cosmos on the same NASA Black Marble 2025 light over land, on the atlas's own cells ([skyglow.py](../pipeline/cosmos_pipeline/skyglow.py)). His rule spreads each patch of ground's light by (d² + 1 km²)^-1.15 out to 250 km, with one scale fitted to 5,775 Globe at Night sky-meter readings. Only his published rule and constants are used, not his map, whose 5 arc-minute cells are too coarse to choose a hill by. Against Globe at Night in the six states neither model ranks places better than the other (see the entry below), and his is about 3 times brighter on land, so neither can be called right.

**How it reads.** Whichever model is brighter gives the low end of each range, and the darker one the high end: Hotham's rule is the brighter at 89% of cells, and the darker mostly at sea and on the coast, where it counts no light from boats. The darkness words follow the low end, as they always have, so a second model can only make them plainer. The details give both values and "level 2 to 3". Best spots and dark areas are ranked by the middle of the two on a log scale: 81 of the 90 best spots stayed, and Bengaluru now has 69 dark areas, Hyderabad 58. The map overlay stays the 2025 sky glow, and its caption names the second model.

**What it costs.** One more byte for each cell of every darkness grid, as a ratio to the sky glow in steps of 3.7%: a region's grid grows from about 0.7 MB to 1 MB.

## December 2026, the 2025 sky glow

**Every darkness value now comes from a 2025 sky glow, not the 2015 atlas alone** (the owner's decisions of 30 December 2026: "The data is too old to be reliable … 2014 data is too old and irrelevant by now", then "yes, build the 2025 sky glow layer and switch everything"). No newer atlas can be used as it stands. Falchi's atlas has no second edition. Lorenz's 2025 atlas states no licence and comes only as pictures. Hotham's 2026 atlas is open (CC BY 4.0) but is one independent researcher's model, from 2023 light. So the pipeline makes its own ([skyglow.py](../pipeline/cosmos_pipeline/skyglow.py)). It takes the 2015 atlas, which is made from 2014 satellite light, and raises each cell by how much NASA Black Marble light around it grew from 2014 to 2025. The light is weighted the way the "may have brightened" flag already weighed it: Walker's law, out to 100 km. The growth is worked out in 0.05° squares and blended between their middles. A square where the satellite saw less than 90% of the ground takes its judged neighbours' growth. The growth never goes below 1: where satellite light fell, a switch to white LEDs the satellite cannot see is likelier than a darker sky. The map, every place, the six states' tiles, the best spots, the dark areas, the leads and the place-list picture all read it.

**What it changes.** On land in the six states, town light grew 2.8 times at the median, 9.3 times at the 95th percentile and 18 times at the 99th. Bengaluru's map area at levels 1 and 2 fell from 69% to 29%, and Hyderabad's from 79% to 33%. Two Hyderabad drafts went one level brighter: Forest Trek Park (4 to 5) and Munnanur Jungle Resort (2 to 3). 21 of the 90 best spots are new. The largest growth, about 1,700 times, is near the Surjagarh iron-ore mine in Gadchiroli: a real new light, so it is kept.

**The growth is counted once.** The planner no longer widens the darkness range downwards where an area brightened: that growth is now in the value itself. The growth is still recorded for each place, and words say so where town light has grown 1.5 times or more.

**Still not enough, and the app says so.** Satellites miss much of the blue light of white LEDs. Globe at Night cannot say how much is missing in the six states. At the 57 places where its charts can be judged (where no map is past the star-count model), observers saw skies about 1.65 magnitudes brighter than the 2025 sky glow and 1.87 brighter than the 2015 atlas, with ranges that overlap, and neither map ranks those places better than chance. A first check quoted 3.22 and 2.75 for 2019 to 2025; it left out the places past the model, which differ from map to map, so it compared different places. Haze and nearby lights explain much of the gap ([report](reports/darkness-haze.md)). Every caption says the sky may be brighter still.

**Hotham's 2026 model, tested the same way** (30 December 2026), did no better: his published map (2023 light, 5 arc-minute cells) and his rule run on Black Marble 2025 light at 30 arc seconds rank the places no better than chance either, and miss by 1.65 and 1.42 magnitudes. His rule is about 3 times brighter than the 2025 sky glow on land, so 50 of the 90 best spots would show a level brighter, but which spots rank best hardly changes (rank agreement 0.94). The sky-meter readings are too few and too doubtful to judge by: 16 at 14 places, 4 of them city centres reading like dark countryside.

D9 holds: the 2025 sky glow is made from the 2015 atlas, so Cosmos stays non-commercial.

## December 2026, six states, steps 2 to 5: any spot, any night

**Cosmos judges any spot in six states, and suggests the best ones, with a huge asterisk** (the owner's decision of 29 December 2026: "The app judges and there is a huge astrick to it"). Telangana, Andhra Pradesh, Karnataka, Tamil Nadu, Maharashtra and Kerala. Every spot shows "Nobody has checked this spot" straight after the answer, in the screen's boldest element, with "Not confirmed" and the restricted land the map marks. Best spots carry "Not checked: chosen from maps by Cosmos". D7 still holds for what it was written for: an unchecked lead or draft never appears under its name. That is why three map names stay out of the search, Devarayanadurga (a peak and a village) and "singoor park": a lead is called by them. Showing them would mean narrowing the build check, and is left for the owner to decide.

**Finding a place happens on the phone.** 186,666 places from OpenStreetMap (hills, peaks, viewpoints, forts, lakes, dams, beaches, camp sites, villages, towns and the 179 districts), under every name the map gives, in English and the local languages, filed by the first letters of each word worth searching by. Close spellings match ("skandgiri" finds Kalawara Betta, also called Skandagiri). What people type is never sent anywhere; the web host sees only which letter-pair file was fetched. Coordinates and map links work too, for places the map does not name. The chosen spot lives after "#" in the address, which browsers never send.

**D7 narrowed: a place that only shares a hidden name may be found** (the owner's decision of 30 December 2026: "yes, narrow the check so those names show up"). Before, the place index left out every map place whose name held the id or name of an unpublished destination or a lead, and the build check failed on any such name anywhere. Now a map place is left out only when it is the hidden place itself: the same map record, or within 0.5 km of it. A place elsewhere that only shares the name stays findable, judged like any other and marked unchecked. Two came back: the village of Devarayanadurga (Tumakuru), 0.75 km from a lead's point, and a park by the Singur dam, about 1.2 km from an unpublished state hotel. The peak of Devarayanadurga stays out: it is the lead's own map record. The narrowing holds only in the place index: the build check reads each file of it by where each place lies, and every other file, the suggested spots included, stays strict. Suggestions never share a name with a hidden place, near or far. The build check now also reads data folded into the code as base64, and the six states' data is never folded in (it hid 317 place files from the check before).

**Maharashtra's outline is its districts.** The western-zone extract's own border runs far into the Arabian Sea, so "the zone minus its neighbours" was twice the state's size. It is now clipped to the 35 districts the extract has, with the land among Nagpur's neighbours standing in for Nagpur, whose border the extract cuts.

**The night report.** For the chosen night, from sunset to sunrise: the answer, the best hours and why, ten stars at the darkest moment (Moon and haze counted), a timeline, sunset and sunrise as seen past the land, the Milky Way's heart or the next good night for it, and what to look for. "From sunset" and "Until sunrise" widen the timeline to the Sun's own times. Within the forecast's 9 days the cloud forecast judges, with the Home screen's rules; beyond it, how often this time of year is clear decides the answer, never the hours. A night already under way only judges the hours still ahead. A night the Moon lights nearly throughout says so; a night with no good stretch for cloud or town light says that instead, never blaming the Moon.

**The land: exact for named high places, rough anywhere else.** The pipeline works out the horizon from 30 m heights for 2,425 named peaks, hills, viewpoints, forts and camp sites, from the highest ground within 150 m of a peak's point, because the map's point often misses the top by 100 m or more. Anywhere else the phone works it out from 460 m cells, each at its highest point. Tested against the exact method: on open country within 0.2° typically and 2.1° at most, but it misses land within a kilometre of a hilltop, so it is labelled rough and says what it leaves out. The Copernicus notice and disclaimer show wherever heights are used.

**Best spots: rules first, then a ranking that is never shown as a score.** Left out if inside restricted land or within about 100 m of its edge (the map draws edges to about 50 m; one peak sat exactly on two parks' shared border), or more than 4 km from any road or track the map shows. The rest are ranked by darkness, open land (the south most), the way in, clear nights from October to April, and winter haze. The best 15 of each state, at least 20 km apart. The Planner lists those within 150 km of the chosen spot.

**The Planner screen is built** (redesign Phase 5, brought forward). Its "being built" note is gone. The test that kept it honest now checks that the asterisk comes before anything about the sky, and that no time is written by hand.

## December 2026, six states, step 1: haze in the darkness model

**Haze now dims the stars of every night** (approved 29 December 2026). Globe at Night worldwide showed the model right in clean air at dark sites and about 2.3 magnitudes optimistic in India; haze and nearby lights explained most of it ([report](reports/darkness-haze.md)). Each night's stars are dimmed by k = 0.127 + 1.086 × aerosol optical depth: the forecast's for the hour, else the typical haze for the month from NASA's VIIRS Deep Blue maps, else 0.16 outside India. The same k scatters moonlight, replacing the fixed 0.30 approved in Phase 6. A town penalty of 0 to 1.4 magnitudes applies only where people start.

**What does not change:** F = 2, the atlas, the Black Marble change, and the darkness words, because "on a moonless night" still describes the place without haze. The ranking can now shift between two places only when their forecast haze differs, which is the point: a hazy night is a worse night. Hyderabad's farthest dark area showed 10 in 10 before; on a typical December night it now shows about 5.

## December 2026, redesign Phase 2: Home

**Home opens with the brief's title** (approved 29 December 2026): the date and town in small type, then "The night is yours." set edge to edge, then the question and the one big answer as before. The title is a greeting and says nothing about the night, so the answer stays the loudest thing on the screen. To keep the whole sky and its controls above the bar on an iPhone, the answer's largest size went from 128 to 88 pixels and the room kept for the sky drawing from 9 to 8 rem.

**"How many stars could you see tonight?" replaces the brief's single score.** The brief asked for a beginner-friendly score. Cosmos has no score it could defend (no arbitrary scores, from the architecture review), but it does have the planner's darkness for any moment, Moon included. So Home shows ten stars where you start, then the same for the darkest area within each trip length from your starting neighbourhood, with the trip time. It is worked out on the phone, at the moment the sky above is shown. Each area keeps "Nobody has checked a place to stop here" and its restricted-land cautions, and the atlas credit says plainly that towns have grown and haze dims stars, so people should expect fewer. Towns outside Bengaluru and Hyderabad say their darkness is not known yet. The start is the neighbourhood people choose, shared with Discover and kept on the device; never their own position.

**The brief's "recommended nearby dark-sky destinations" are dark areas, not places.** Home lists no named places: unchecked leads are never suggested (D7), and checked places live in Discover with their full plans. "Plan the trip" opens Discover with the start and tonight already chosen.

**Coming up lists the next three events worth a look** from the same year of events as the Events screen, with their dates and ratings, and the galaxy card. Nothing is listed when there is nothing worth it; no event is invented to fill the space.

## December 2026, redesign Phase 1: a design system and five screens

**The new design is built in the existing app, not rewritten in SwiftUI** (approved 29 December 2026). The brief asked for native SwiftUI. The astronomy, weather and trip-planning code is TypeScript with more than 800 tests, the astronomy library has no Swift version, and the website would have been lost or kept as a second app. On iPhone the app already gets the system font, haptics and the dark appearance through Capacitor. What it cannot have is Apple's own symbols, which only native apps may use, so the drawings are Cosmos's own in the same style. The design system is described in [DESIGN.md](DESIGN.md).

**The brief's colours replace the violet and the sky black** of the entry below: an almost-black navy ground, indigo for what can be pressed, cyan for what is good or happening now, lilac as a rare highlight. Two choices go beyond the brief: an amber kept for cautions and "not checked" labels, so they never read as decoration, and no third text colour, which would be too faint to read on the raised surfaces. The black-and-white restyle asked for earlier the same day was set aside, unfinished, in `git stash` ("Black-and-white restyle, set aside 29 Dec 2026"), when the brief replaced it.

**Type is the device's own** (SF Pro and SF Mono on Apple devices). No font file is downloaded or bundled, and the five font packages are gone. 1rem is now the 17-point body, so every size is one of Apple's text styles, and on iPhone the text follows the reader's chosen size. Everything set in rem is therefore about 6% larger than before. The sky panel now grows rather than squeeze its open sky when the words and tools above and below it are tall.

**Five screens: Home, Explore, Discover, Planner, Events.** `/plan` is now `/discover` (and `/plan/<id>` is `/discover/<id>`), `/coming-up` is `/events`, and Learn's index is Explore's first version at `/explore`; its articles keep their `/learn/…` addresses for now. Each screen shows what it showed before until its own phase rebuilds it. Planner has nothing of its own yet, so it says so and points to Discover rather than show a sample plan.

## December 2026, interface: one answer on every screen

**Every screen opens with its question and a one- or two-word answer** (asked for on 29 December 2026: easier for anyone, and bolder). "Is tonight worth it?" gets "Yes.", "Maybe." or "Not tonight." "Where should I go?" gets the night, then the place and when to leave. "What is worth waiting for?" gets a date. The answer is set as wide as its column allows, in Archivo at its narrowest and heaviest, and a better answer is drawn brighter. It rises from its own baseline once when it appears, and not at all for people who ask for less motion.

**The page is the sky's own black,** #05070c, so the sky drawing and the page read as one surface. Violet stays only for what a person can press. Streetlight orange is only for city light and cautions. The fonts are unchanged.

**Plan is called "Where to go" in the tab bar,** which now has drawings, because it is the question the screen answers. Its address stays `/plan`.

**Dark areas show how many stars you would see,** as ten stars: lit for the low end of the planner's darkness range for that night, outlined up to the high end, none when darkness is unknown. It draws the same numbers the plan already gave in words.

**Caveats are folded, never what Cosmos cannot vouch for.** On an area's card, "Nobody has checked a place to stop here" and any restricted land nearby are always shown. Hills, the 2015 data, late drives and the like sit under "N more things to know", and the full plan still lists every one. Licence notices and sources fold under "Where the information comes from", except the atlas credit under the map.

**A first visit gets one welcome screen:** the two questions and what stays on the phone. It is remembered on the device only.

## December 2026, planner: Phase 11

**There is always a plan** (approved 29 December 2026). This changes the second half of D7. "Dark areas show only on the overlay" becomes: the Plan screen may suggest the darkest areas within reach, always as areas and never as places to stop, each labelled "Nobody has checked a place to stop here". The first half stands. Unchecked named places, Bengaluru's 12 leads and Hyderabad's 9 drafts, are still never suggested, and checked places are still listed first, on their own, never mixed with areas. See the [Phase 11 report](reports/always-a-plan.md).

**An area is a square of 6 by 6 atlas cells,** about 5.5 km a side, judged by the median of its 36 cells. A single cell would point at one dark field. A square is wide enough to hold villages, farms and stays where someone may be allowed to stop.

**An area is the darkest square whose middle a trip of the chosen length reaches on clear roads,** for each starting point, way of travelling and longest trip of 45, 90 and 180 minutes. Trips stay under 3 hours, because longer ones need a confirmed stay (D8) and an area has none.

**Squares near restricted land are left out.** A square is dropped when its middle, or the road its trip ends on, is inside land OpenStreetMap marks as protected, military or reserved forest, or within 1 km of its edge (the screen's `near_km`, as for leads). Without the margin, one Hyderabad area's middle was 20 m from a tiger reserve. Restricted land within 4 km is named on the card, with what to do: "do not go into it at night unless you have booked an official stay", and for military land "never go onto it". Map boundaries are approximate, so this is a caution, not a guarantee.

**The road must come within 2 km of the square's middle,** or the trip would end somewhere other than the area it names.

**A square that other choices already use wins if it is at most 10% brighter,** by judgement. Fewer areas then need a forecast. This and the 1 km margin took Hyderabad from 98 areas to 73. Bengaluru has 89. Together they need 124 weather squares.

**An area is named after the nearest town or village on the map:** "Around Chamapur" within 6 km, otherwise "7 km from Kundaram". The name is the settlement's, never a lead's or a draft's own name.

**The darkness grid uses the atlas's own cells.** The map box's edges do not fall on the atlas grid, so the grid starts at the cell holding the box's north-west corner. Brightness is stored as a 16-bit logarithmic code, accurate to within 0.013%, so the app can judge any point the person chooses. Each square also stores the change in night lights since 2014. That needed more Black Marble tiles for each year: h25v06 and h26v06 for Hyderabad, and h26v07, h25v08 and h26v08 for Bengaluru.

**Areas get their forecasts in the region's one request,** with the destinations, so the request never shows where the person starts.

**The person can plan for their own spot,** chosen on the map or typed in as a maps app copies it. It stays on the device, in the page address and the browser's storage. Its weather comes from the 10 km square around it, as Tonight's does. Its trip is read from the reachable areas, so it is a 15-minute range, and only within 3 hours. Its route is not worked out, so night closures and rush-hour time are unknown and the plan says so. It counts as an overnight stay only when the person says they are staying, and a spot that may be 3 hours away is planned only then, as D8 requires. Its card says "Cosmos has not checked this spot".

**The map caption now says "A dark area is not by itself a place to stop",** in place of "not a place to visit", which the area cards contradicted. It still warns that many dark areas are private land, forest or closed at night.

## December 2026, planner: Phase 10

**The city is its urban centre in the Global Human Settlement Layer** (approved 29 December 2026), not land OpenStreetMap marks as built-up. That land held 12% of the named neighbourhoods within 15 km of Hyderabad's point, against 69% in Bengaluru, so the old rule gave Hyderabad 12 starting points. The urban centre holds 97% of Hyderabad's and 96% of Bengaluru's, and is found the same way for any city, however well its land use is mapped. Starting points are still OpenStreetMap's named places 3 km apart (D4). Bengaluru's were made again by the new rule: 72 in place of 104, none of them reviewed yet. See the [Phase 10 report](reports/hyderabad-region.md).

**The settlement grid is the 2020 one.** R2023A was published in 2023, so its 2025 and 2030 grids cannot be observations. The JRC's documentation sites were unavailable on 28 and 29 December 2026, so the file's checksum is the one Cosmos first downloaded, and the definition is quoted from the UN Statistical Commission's 2020 background document.

**Urban-centre cells join only where they share an edge.** Cells meeting at a corner stay apart, the stricter reading of "contiguous".

**Reachable areas must stay 5 km inside the extracts' outlines.** Roads end where an extract ends, so an area cut short at a missing state would stop at the edge rather than cross it. The travel step reads Geofabrik's outline of each extract and refuses to go on otherwise.

**The place list's map keeps a fixed box,** 75.5° to 81.5° E, 15° to 20.5° N, the area its pre-made glow picture was drawn for. It used to read Hyderabad's hand-made map area, so Hyderabad's map area from the pipeline would have misplaced the picture. This was the one line of app code Hyderabad needed. The links to each city on that screen are now a list, because two of them ran together.

**A region can be made from several Geofabrik extracts,** each cut to the region's box and then merged with osmium, so an object on a border counts once. Hyderabad needs the western zone for Maharashtra. A region with one extract records exactly what it did before.

**Each region has its own routing tiles,** in `pipeline/cache/valhalla/<region>/`. What the tiles depend on is now the router's image, the map data and our limits, not the settings file, which names the folder. Bengaluru's tiles were moved, not rebuilt, after a check that they match.

**The pipeline never overwrites a review sheet it did not write.** Each of its sheets starts with its own title, and a step stops before any work if the file has another. Hyderabad's sheet was written by hand.

**Leads can give a position instead of a map record.** Hyderabad's drafts have no map records, so its nine leads repeat their records' positions, sources and words, and a test keeps them in step.

## December 2026, planner: Phase 9

**No destination was published.** Publishing needs calls or visits and a second reviewer (docs/place-checks.md). This phase built everything around them, so the first checked place becomes plannable with four commands. See the [Phase 9 report](reports/first-destinations.md).

**The pipeline learns of published destinations from `pipeline/regions/published.json`,** made from the records by `npm run published-places`. It cannot read the records, which hold drafts. Two tests guard both ways: the region's data holds nothing for a destination that is not published, so no draft's position reaches the app, and every published destination has darkness, a horizon and a trip from every starting neighbourhood.

**Each trip is routed on its own**, with Valhalla's `/route`, not taken from the matrix, so it comes with its path. The path is simplified to within 0.0005° (about 55 m, under a pixel where the app frames it) and stored with precision 5. In a trial to the ten leads, 2,080 trips took 22 seconds, their times matched the matrix (middle difference 0 minutes, the middle half within a minute), and the ten places would add about 70 KB to each group's file, now about 135 KB.

**Warnings skip the first 3 km of a trip,** the person's own neighbourhood: in the trial, starting points inside gated layouts were otherwise warned of "a road the map marks private". Tracks and unpaved stretches need 0.5 km to count. Closures count along the whole trip. A closed road with no name or number is described ("an expressway slip road"), and an unnamed slip road closed at the same hours as a named road on the trip is folded into it.

**Long trips are read back in pieces under 190 km.** Valhalla's `trace_attributes` refuses paths over 200 km. Raising that limit would change Valhalla's settings file and so rebuild every routing tile, which the limit does not affect.

**Globe at Night is used to test the darkness model,** under CC BY 4.0, from its yearly files. Most Indian rows give universal time 5½ hours the wrong way, so it is worked out from local time. Positions given to fewer than 2 decimal places are dropped, as are impossible meter readings. The research file keeps positions to about 1 km and no comments. Observations count by place. The result, about 2.3 magnitudes fewer stars than the model predicts, changes no rule: see [the comparison](reports/darkness-comparison.md).

**A visitor's Milky Way is set against the atlas level:** clear at levels 1 and 2, faint at 3, not seen from 4.

## December 2026, planner: Phase 8

**Places is now Plan, at `/plan` and `/plan/<id>`.** A region with starting neighbourhoods gets the planner. A region without them, Hyderabad for now, keeps the old list of places on the same screen, and its places' pages say trip plans need starting neighbourhoods first.

**The choices live in the address, after the # sign.** Browsers never send that part to a server, so a plan can be bookmarked or shared without the host seeing it. Every value is checked when read, and anything unknown is dropped. On the device, only the starting neighbourhood's id is remembered (`cosmos:start`), never a position.

**"Use my location" looks no further than 10 km** (`PLAN_FROM_KM`) from a starting neighbourhood, by judgement: starting points are about 3 km apart, so 10 km covers a region's edge without claiming somewhere far away. Further out, the screen says so and asks the person to choose.

**"This weekend" means the Friday and Saturday evenings.** On a Saturday it means tonight only. "Choose dates" allows up to 31 nights, none past and none more than a year ahead.

**The longest trip offers each travel-time line, plus 6 hours for a night's stay** (`LONGEST_STAY`), by judgement. Trips of 3 hours or more still need a confirmed stay (D8).

**Live traffic is a link that carries only the destination.** Google Maps for everyone, as its documentation allows with no starting point, so the maps app starts from wherever the person is. Apple Maps is offered too on Apple devices; it has no two-wheeler mode, so that link is for driving.

**The travel files' `destinations` now have a set shape,** for Phase 9: `destinations[origin][destination][mode]` is a trip (minutes, km, city km, warnings, closures) with an optional route, an encoded polyline with precision 5. The app checks it (`travelProblems`).

**Outlines are drawn simpler than they are stored.** The reachable areas follow roads, so their edges are jagged at 0.001°. The map simplifies them to within 0.004° (about 400 m) before drawing; the planner still uses its own trip times, not the drawing. Dashed and dotted lines broke up on those edges, so the lines are solid, told apart by width and brightness, and each is labelled at the highest point of its area that is on screen.

**The Copernicus notice is shown wherever a horizon was modelled,** on each trip plan, and with the disclaimer under "Where the information comes from" on the Plan screen.

**Invented places, for development only.** With no published Bengaluru destination, `/dev/plan` shows the screen with seven invented places, each named "(not a real place)", over the real starting neighbourhoods, lines and darkness map. The pages exist only while `npm run dev` runs, and the build's check found no trace of them.

## December 2026, planner: Phase 7

**Destinations are asked about by id, and the app asks for all of them.** The weather service looks each id up in `src/content/weather-points.json`, which lists only published destinations with their 10 km squares. So the service cannot be used to fetch weather for anywhere else, and no draft reaches it. The planner always asks for every published destination in the region, never only those in reach, so the list cannot reveal the starting point. The phone app asks Open-Meteo for the same squares itself.

**`weather-points.json` is made by `npm run weather-points`, not by hand.** The weather service cannot read the destination list, which holds drafts. A test fails whenever the file and the published destinations disagree.

**One request asks for up to 50 squares, and each square counts as 2 calls.** Open-Meteo states no limit on places per request, and does not say how a request for several places counts, so each place counts in full: cloud and haze. When the day's calls cannot cover every square, the ones it can afford are fetched and the rest say the limit was reached, or show an older forecast with its age.

**Answers are matched to places by position.** Open-Meteo answers in the order asked and marks every entry after the first with `location_id`. Its coordinates cannot be used, because Open-Meteo moves each point to its own grid: 13.0 came back as 12.97. An answer out of order is refused.

**Destinations share Tonight's saved forecasts, 9 days ahead.** A destination in the same 10 km square as a town costs nothing extra.

## December 2026, planner: Phase 6

**The darkness words follow the atlas levels, not the proposal's numbers.** With Krisciunas and Schaefer's moonlight and Crumey's eyesight checked against the papers, 0.6, 0.3 and 0.1 called a sky "Excellent" after the Milky Way was lost. The thresholds are now the darkness factor at the edges of the atlas authors' levels: 0.817, 0.472 and 0.287. See [PLANNING_ENGINE.md](PLANNING_ENGINE.md), section 15.

**F = 2 and k = 0.30.** F is Crumey's notional field factor. k is Krisciunas and Schaefer's own example for a dark-sky site: their table's 0.172 is from Mauna Kea, at 2,800 m, which has much clearer air. Both are in `PLAN_RULES`, to be checked against what visitors report.

**Skies past 18.9 magnitudes per square arcsecond are not modelled.** Crumey's approximations stop there. A high full Moon gets there, so on such nights the darkness range runs from 0.

**A warning against being somewhere after dark is now its own fact, `afterDarkWarning`.** Free-text safety notes cannot be checked by code. While a confirmed warning stands, the place is hidden everywhere.

**Rush hours are weekdays from 5 pm to 8 pm, by judgement.** TomTom publishes the average and evening-rush times used for decision D10, but it works out each city's busiest hours itself and publishes no fixed hours.

**The weather factor covers the whole usable night, and a short good stretch falls back to mixed hours.** Both keep the rule that more cloud never raises a score. The tests found the second case.

**Eclipses of the Sun stay on Coming Up.** The planner plans nights.

**A peak a day away was being missed.** `whenEarthReaches` searched a year-long window, and when the date was a day or two off, it could return the next year's. Coming Up could then drop a shower about to peak. It now estimates the date from the Sun's average speed and searches 10 days around it.

## December 2026, planner: Phase 5

**The protected-area screen judges each area by its own tags,** from OpenStreetMap only (D9). Sanctuaries, national parks, tiger, conservation and community reserves, reserved or state forests and protected areas of unknown kind are flagged "restricted unless an official stay". Eco-sensitive zones, heritage sites, corridors and sacred land are only noted: the sheet says to ask about rules and makes no claim about the law. Military land is flagged, and map candidates on it are left out. A place within 1 km of a restricting area's edge is flagged too, by judgement, because boundaries are drawn by hand. See the [Phase 5 report](reports/bengaluru-leads.md).

**Four official stays became leads:** Hotel Mayura Biligiri and K Gudi Wilderness Camp at BR Hills, Hotel Mayura Nisarga at Pearl Valley, and Bannerghatta Nature Camp. They are the stays on the KSTDC and Jungle Lodges lists within about 3 hours that were not leads already, leaving out those in or beside a town. Every lead now records what its official page says and the day it was read.

**Map candidates must be dark, in reach and named:** atlas level 2 or darker, within 3 hours by car of some starting point, and with a name. Places to stay within 500 m of one another count as one. Peaks are listed only in `leads.json`, because nobody can be called about them.

**The review sheet is generated, and keeps what people write.** Its questions come from place-checks.md at every run. An answer for a lead or question that has gone stops the run, so nothing anyone wrote is dropped without a person deciding.

**Leads are hidden words in the build check,** like unpublished destinations, until a lead is added to the destination list, whose status then decides.

**Travel times to leads shift by up to 24 minutes with the other places in the request.** Valhalla's matrix and its single routes also disagree by as much. The travel step is unchanged. Phase 6 must decide how destinations get their times.

## December 2026, planner: Phase 4

**Horizons count every cell in every direction it covers,** so each value is the highest land within half a degree either side. A narrow peak between two directions is never missed. Close by, counting whole 30 m cells errs towards a higher horizon, on purpose. See the [Phase 4 report](reports/bengaluru-horizon.md).

**The pipeline reads land until no higher land could matter,** instead of stopping at a fixed 50 km. The limit is Anamudi, 2,695 m, the highest south of the Himalayas, and the run stops if any tile is higher. Beyond 50 km land is read in 270 m blocks at their highest cell.

**Ground within 90 m is left out,** by judgement: a 30 m surface model shows mostly trees and buildings there, which visitors record.

**Copernicus's notice and disclaimer travel with the data.** `horizon.json` carries both. The Plan screen must show the notice wherever it uses a horizon, and the disclaimer wherever Cosmos states its terms (licence Article 6).

**SRTM was not used.** An independent second method and known summit heights checked the profiles instead.

## December 2026, planner: Phase 3

**The pipeline reads the atlas,** with Rasterio, and gives the same level as the Node script for every Hyderabad draft. The Places map keeps the picture that script drew until Hyderabad moves to the pipeline, so nothing working was replaced.

**The change since 2014 weighs light by distance** (Walker's law, distance to the power -2.5, out to 100 km), not by plain circles. Dark places take most of their glow from distant towns. A ratio of 1.5 flags "may have brightened", by judgement. It only ever widens darkness downwards and never replaces the atlas value. See the [Phase 3 report](reports/bengaluru-darkness.md).

**The change was worked out from the 2014 and 2025 files.** All 7 Bengaluru leads cross 1.5, from 1.66 to 3.30, mostly through faint rural light nearby, while the city cores are flat. Other settings for the floor, falloff and reach leave all 7 above 1.5, so the result does not hang on those choices. The threshold is kept for now. It changes nothing in the app until there are destinations, and it is listed as an open question. Before a token exists, `darkness.json` says why the change is missing, rather than leaving it blank or guessing.

**LAADS needs the account to have signed in once on its website.** Until then it sent every download to its licence page, even with a valid token. The pipeline's message now says so, instead of blaming the token.

**The overlay is clipped to the region's map box** and fetched whole by the app, so it does not depend on the server answering partial requests. The official `pmtiles` tool writes it, and a separate reader in the pipeline checks it.

**The dev map is left out of the finished site.** It answers "not found" outside development, and its parts are loaded straight from the source files by the development server. The bundler keeps files imported in the usual way even inside code that never runs, so a normal import would have shipped the 274 KB overlay unseen.

**The map style takes its glow as a source:** one picture for the Places map, or a region's tiles.

## December 2026, planner: Phase 2

**Villages the city has grown around count as starting points.** With suburbs, quarters and neighbourhoods only, parts of Bengaluru were 14 km from a starting point, because the map tags many places on the edge of the city as villages. Villages and hamlets inside the built-up area now count, after the other kinds. This widens decision D4's "neighbourhoods". The [Phase 2 report](reports/bengaluru-travel.md) has the numbers.

**Well-known names first.** Places with a Wikidata or Wikipedia link in OpenStreetMap are taken before others, so a recognisable name wins over an obscure one nearby.

**The built-up area comes from land use in the map,** not satellite light, which arrives in Phase 3.

**Two-wheelers use Valhalla's motorcycle option.** It kept off every road closed to motorcycles. The scooter option drove one and failed from some starting points.

**Top speeds are India's legal maximums:** 120 km/h for cars, 80 for two-wheelers, from S.O. 1522(E) of 6 April 2018. The lower limits on two-lane roads are not applied, so times lean short. The app already says "at least".

**Travel times to leads stay out of the app's files.** They are in `research/generated/`, and a test checks that no lead's id or name is in the app's region data.

**Reachable areas are smoothed in proportion to their size** and stored as encoded polylines. Without this, the files came to 91 MB; with it, 3.2 MB.

**Bengaluru's region record reads its generated data,** so the app's own rules check it: spacing, map records, provenance, and a map wholly inside India. This adds about 7 KB, compressed, to the Places page. No screen shows it yet.

**Generated files are made from OpenStreetMap,** so they are published under the ODbL, with credit, as CITY_INTELLIGENCE.md section 6 recommends.

## December 2026, planner: Phase 1

**Places became destinations.** The nine Hyderabad drafts moved to `src/content/destinations/hyderabad.ts` with every confirmed fact, link and date unchanged, checked by script. New facts start as not confirmed: hours, months closed, parking, water, horizon notes and the sky seen on a visit. Screens read exactly as before, checked by comparing their text before and after.

**A calculated value must say where it came from.** Town light and drive times now carry a source, link, date and kind. Without them, the destination is hidden, like a fact with no check.

**Only a visit can confirm the sky.** `skySeen` refuses phone calls and official pages.

**An open report hides a destination.** "Hide a place as soon as a problem is reported" is now enforced by the app, not left to memory.

**Candidates never appear, even while developing.** They belong in review sheets. Drafts still show in `npm run dev`, marked.

**"Wholly inside India" is now a rule a test can check.** `INDIA_ONLY` lists areas where all land is Indian. For now there is one, southern India from 10° to 21° N and 72° to 87° E. Every region's map must fit inside one of them, and the test checks they exclude points just inside Sri Lanka, Pakistan, Nepal and Bangladesh. Hyderabad's map area is unchanged.

**Bengaluru has its city point only.** Its map area, starting neighbourhoods and data versions come from real travel times in Phase 2, not from a guess now.

**A region's name and point come from its city**, so there is one source for them.

## December 2026, planner: Phase 0

All eleven decisions in [ARCHITECTURE.md](ARCHITECTURE.md) section 12 were approved on 27 December 2026:

1. Keep SvelteKit, with no rewrite in React and Next.js.
2. No always-on backend or database for now. Python runs offline only.
3. Run Valhalla on this Mac in a container, with Colima and the Docker command-line tool.
4. Starting points are named OpenStreetMap neighbourhoods about 3 km apart.
5. Bengaluru first. The Hyderabad drafts stay as drafts.
6. The planner counts moonlight for dark-sky goals. Tonight's rule stays.
7. Unverified places stay out of the finished app. Dark areas show only on the overlay.
8. Three groups: quick escape (up to 45 min), worth the drive (45 min to 3 h), destination experience (3 h or more, overnight stay required).
9. Cosmos stays non-commercial while it uses the 2015 atlas. WDPA is not used.
10. Clear-road times with a labelled rush-hour allowance for the part inside the city, and a link to live traffic.
11. A free NASA Earthdata account, to be opened by the project owner before Phase 3.

This replaces the unapproved Increment 4.

## December 2026, iPhone app and new look

- **One codebase.** The iPhone app is the same site inside Capacitor. A separate Swift app would mean writing and checking everything twice.
- **The look comes from Squat Check.** Its three fonts, graphite, warm off-white, one violet, square corners and hairline rules replace midnight blue and amber. Violet now marks what can be pressed. The old look is on the `main` branch.
- **The sky is drawn on the graphics chip.** It uses NASA's Milky Way, 8,874 stars and the real Moon, in their calculated places. A device that cannot do this gets the earlier, simpler sky.
- **Three steps show what hides the stars:** in the city, away from it, above the clouds. The app opens on the clearest one, so a cloudy night is still beautiful. The headline still says to skip it.
- **The Milky Way is drawn brighter than eyes see.** The screen says so. Cloud shapes, city lights, boulders and meteors are drawings. The amount of cloud follows the forecast.
- **The phone app asks Open-Meteo itself**, because there is no public Cosmos server. It uses the same rounded place, rules and limits as the weather service, from the same file.
- **Draft places stay out of the phone app** too. It is made from the finished site.
- **Holding the phone up** finds north while the phone is low, then keeps that correction when it is raised, because compasses flip near upright. This needs trying on a real phone.

## December 2026, Increment 3

**Official pages were found, but no place is published.** They prove that guests can stay overnight. None says guests may watch the sky, and the rules ask for a second person to read the evidence. That date is now a required field. See [the review sheet](reviews/hyderabad.md).

**Drafts show only in `npm run dev`, clearly marked.** The finished site is built without them, and `scripts/check-build.mjs` fails the build if a draft's name appears in it.

**"Open sky" is its own fact.** A hotel room does not prove there is anywhere to look up. While it is unknown, the list tells people to ask.

**The map cannot show any national border.** It stops inside India, between 75.5 and 81.5 degrees east and 15 and 20.5 degrees north. It also draws its own short list of layers, with no borders, countries or states, so a change at the map provider cannot add one. Bengaluru will need a second area, also inside India. Checks are in `tests/map.test.ts`.

**The map is an extra. The list is the page.** The map library is large (308 KB compressed), so it loads only here and only when there are places to show. If it fails, the list still has everything.

**Drive times are "at least".** They assume empty roads, and 1 hour 55 minutes to Munnanur looks optimistic. Places within 5 km of each other share a pin.

**Town light is from 2015** because it is the only world map with a licence we can use. The words for each level follow the atlas authors' own limits, such as where the Milky Way is lost.

**Towns within 50 km of a listed city use its places.** Farther away, drive times from that city would mislead.

## December 2026, Increment 2

**Showers fade at their published speed.** The first version used the peak rate all night and told people to plan for the 2027 Quadrantids. Their peak lasts hours and falls at 9 am in India, so about a quarter of the advertised rate is left by dark. Five showers have no fade figure yet.

**"Worth planning for" needs 30 meteors an hour under a perfect sky.** People see perhaps half of that from a good rural spot. A lower bar would send them out at 4 am for very little.

**Dates after midnight use the date on the clock.** "Early Monday, 4 January" is clear. "The night of 3 January" is not.

**Usual cloud comes from satellites, not a weather model.** The MVP plan used Open-Meteo's model for two cities. NASA's record covers all of India and is an observation. It is clearer than the model for Bengaluru in January (64% against 43%), so treat either as a rough guide. Each square is about 110 km wide.

**The clear-night record lowers event ratings.** It is the main reason most monsoon events say skip.

**All screens share one town and one clock,** in `place.svelte.ts`.

## December 2026, Increment 1

**The weather service is the only server code.** It stores forecasts for 10 km squares and a daily call count, and nothing about who asked. It stops at 8,000 Open-Meteo calls a day. The free limit is 10,000.

**If Open-Meteo fails, a forecast up to 12 hours old is still shown, with its age.** Older than that, Cosmos says the weather is missing. The sky still works.

**The Moon never lowers a verdict.** It is the easiest thing to enjoy from a city. Cosmos explains what it hides instead. See [verdict.md](verdict.md).

**Any Indian town of 15,000 people or more, not only two cities.** The sky and forecasts work anywhere, so there was no reason to limit it. Places will still start with Hyderabad and Bengaluru.

**"Use my location" keeps only the nearest town.** The exact position is used once on the device, then dropped.

**The sky is real, with four liberties, and the page says so or shows it plainly.** The Moon and planets are drawn larger. The boulders are a drawing. Forecast cloud is an even veil, because nobody can know where each cloud will be. Haze fades all stars equally.

**Stars are drawn as a few long paths.** Hundreds of separate elements would be slow on modest phones.

## December 2026, Increment 0

**Static pages, no server.** Every page is built ahead of time and calculates the sky on the visitor's device. A small separate weather service comes in Increment 1, so pages keep working if it fails.

**No database.** Places and showers are few and need review, so they are TypeScript files. The compiler checks each entry, and Git keeps the history.

**A night runs from noon to noon, India time, and is named after its evening.** Before sunrise, "tonight" is the night still going on. After sunrise, it is the coming evening.

**Meteor dates are calculated, not stored.** Published peaks are positions on Earth's orbit, measured against a year-2000 reference. The astronomy library uses a reference that slowly drifts. Without correcting for this, peaks land about 9 hours early, which changes the recommended night about half the time.

**Eta Aquariids: show the night, never the hour.** The IMO 2027 calendar's time and position for this shower differ by about 6 hours.

**Altitudes ignore the air's bending of light.** This matches the NASA JPL reference. The effect is about half a degree at the horizon and almost nothing higher up. Rise and set times do include it.

**Private places only if they openly accept visitors or bookings.** Excluding all private land would rule out most campsites and resorts.

**A place check lasts six months.** After that the place is hidden until someone checks again.

**SvelteKit 3 differs from most tutorials.** Configuration lives in `vite.config.ts`, and `#lib` replaces `$lib`.

**TypeScript 7.** The Svelte checker still calls its support experimental. If it causes trouble, TypeScript 6 is the fallback.
