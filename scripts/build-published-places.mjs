// Rebuilds pipeline/regions/published.json: where each published destination is, for the pipeline.
// Run after publishing, pausing or moving a destination: npm run published-places
//
// The pipeline is Python and cannot read the destination records, which also hold drafts. From this list it works
// out darkness, a horizon and trips from every starting neighbourhood for published destinations only, so no
// draft's position reaches the region's data. tests/published.test.ts fails if this file is stale.
import { writeFile } from 'node:fs/promises';
import { destinations } from '#content/destinations/index.ts';

const places = Object.fromEntries(
	destinations
		.filter(({ status }) => status === 'published')
		.toSorted((a, b) => (a.id < b.id ? -1 : 1))
		.map(({ id, regionId, name, at }) => [id, { region: regionId, name, lat: at.lat, lon: at.lon }])
);
const file = { about: 'Made by scripts/build-published-places.mjs from the published destinations. Do not edit by hand.', places };
await writeFile(new URL('../pipeline/regions/published.json', import.meta.url), `${JSON.stringify(file, null, '\t')}\n`);
console.log(`Listed ${Object.keys(places).length} published destinations for the pipeline.`);
