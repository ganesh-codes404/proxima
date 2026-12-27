// Rebuilds src/content/weather-points.json: the 10 km weather square of every published destination, by id.
// Run after publishing, pausing or moving a destination: npm run weather-points
//
// The weather service fetches forecasts only for the squares listed here, so it cannot be used to fetch weather
// for anywhere else, and the phone app asks for the same squares. Only published destinations are listed, so no
// candidate or draft reaches the weather service. tests/destination-weather.test.ts fails if this file is stale.
import { writeFile } from 'node:fs/promises';
import { destinations } from '#content/destinations/index.ts';
import { roundPoint } from '#lib/core/location.ts';

const points = Object.fromEntries(
	destinations
		.filter(({ status }) => status === 'published')
		.toSorted((a, b) => (a.id < b.id ? -1 : 1))
		.map(({ id, regionId, at }) => {
			const { lat, lon } = roundPoint(at);
			return [id, { region: regionId, lat, lon }];
		})
);
const file = { about: 'Made by scripts/build-weather-points.mjs from the published destinations. Do not edit by hand.', points };
await writeFile(new URL('../src/content/weather-points.json', import.meta.url), `${JSON.stringify(file, null, '\t')}\n`);
console.log(`Listed ${Object.keys(points).length} published destinations.`);
