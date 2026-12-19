# Decisions

Newest first. Add an entry when a choice would surprise someone reading the code.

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
