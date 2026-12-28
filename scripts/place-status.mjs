// What each destination still needs before it may be published: npm run place-status
//
// For the people checking places (docs/place-checks.md). Lists every destination by region, with its status and
// anything left: unconfirmed facts, the second review, the re-check date, and, once published, the generated lists
// and the region's darkness, horizon and trips.
import { readdirSync, readFileSync } from 'node:fs';
import { destinations } from '#content/destinations/index.ts';
import { stillNeeded } from '#lib/destinations/readiness.ts';
import { regions } from '#content/regions.ts';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const weather = read('src/content/weather-points.json').points;
const pipeline = read('pipeline/regions/published.json').places;

function regionData(region) {
	if (!region.origins.length) return () => null;
	const folder = `src/content/regions/${region.id}`;
	const darkness = read(`${folder}/darkness.json`).destinations;
	const horizon = read(`${folder}/horizon.json`).destinations;
	const travel = readdirSync(new URL(`${folder}/travel/`, root)).map((file) => read(`${folder}/travel/${file}`).destinations);
	return (id) => ({
		darkness: id in darkness,
		horizon: id in horizon,
		originsWithTrips: travel.reduce((sum, trips) => sum + Object.values(trips).filter((to) => id in to).length, 0),
		origins: region.origins.length
	});
}

const today = new Date();
for (const region of regions) {
	const here = destinations.filter(({ regionId }) => regionId === region.id);
	console.log(`\n${region.name}: ${here.length ? `${here.length} destinations` : 'no destinations yet'}`);
	const dataOf = regionData(region);
	for (const destination of here) {
		const left = stillNeeded(destination, today, { weather: destination.id in weather, pipeline: destination.id in pipeline, region: dataOf(destination.id) });
		console.log(`  ${destination.id} (${destination.status}): ${destination.name}`);
		console.log(left.length ? left.map((item) => `    - ${item}`).join('\n') : '    Ready: nothing left to do.');
	}
}
