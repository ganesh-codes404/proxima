# Decisions

Newest first. Add an entry when a choice would surprise someone reading the code.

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
