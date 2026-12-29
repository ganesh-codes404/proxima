// Rebuilds src/content/weather-points.json: the 10 km weather square of every published destination and every dark
// area, by id. Run after publishing, pausing or moving a destination, and after the pipeline's areas step:
// npm run weather-points
//
// The weather service fetches forecasts only for the squares listed here, so it cannot be used to fetch weather
// for anywhere else, and the phone app asks for the same squares. Only published destinations are listed, so no
// candidate or draft reaches the weather service. tests/destination-weather.test.ts fails if this file is stale.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { destinations } from '#content/destinations/index.ts';
import { weatherPointsFor } from '#lib/weather/points.ts';

const folder = new URL('../src/content/regions/', import.meta.url);
const areas = {};
for (const region of await readdir(folder)) {
	try {
		areas[region] = JSON.parse(await readFile(new URL(`${region}/areas.json`, folder), 'utf8'));
	} catch (error) {
		if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
	}
}
const points = weatherPointsFor(destinations, areas);
const file = {
	about: 'Made by scripts/build-weather-points.mjs from the published destinations and the dark areas. Do not edit by hand.',
	points
};
await writeFile(new URL('../src/content/weather-points.json', import.meta.url), `${JSON.stringify(file, null, '\t')}\n`);
const dark = Object.values(areas).reduce((total, file) => total + Object.keys(file.areas).length, 0);
console.log(`Listed ${Object.keys(points).length - dark} published destinations and ${dark} dark areas.`);
