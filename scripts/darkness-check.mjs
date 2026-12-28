// Sets the darkness model against what people saw (docs/ROADMAP.md, Phase 9): npm run darkness-check
//
// 1. Globe at Night observations in each region's map area, from the pipeline's skycheck step
//    (research/generated/<region>/globe-at-night.json). Those made in twilight or with the Moon up are left out.
// 2. Every destination where a visitor recorded what the sky looked like (`skySeen`).
//
// Writes research/generated/<region>/darkness-comparison.json, and docs/reports/darkness-comparison.md explains
// it. The app never reads either.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { destinations } from '#content/destinations/index.ts';
import { position } from '#lib/sky/engine.ts';
import { byPlace, spread, unfit, visits } from '#lib/planner/observed.ts';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const regions = readdirSync(new URL('src/content/regions/', root), { withFileTypes: true }).filter((entry) => entry.isDirectory());

for (const { name: region } of regions) {
	const source = `research/generated/${region}/globe-at-night.json`;
	const darkness = read(`src/content/regions/${region}/darkness.json`);
	const atlasOf = (id) => darkness.destinations[id]?.brightness ?? null;
	const seen = visits(
		destinations.filter(({ regionId }) => regionId === region),
		atlasOf
	);

	let globe = null;
	if (existsSync(new URL(source, root))) {
		const { observations } = read(source);
		const left = { twilight: 0, 'moon-up': 0 };
		const fit = observations.filter((o) => {
			const at = { lat: o.lat, lon: o.lon };
			const time = new Date(o.ut.replace('Z', ':00Z'));
			const why = unfit(position('Sun', at, time), position('Moon', at, time));
			if (why) left[why] += 1;
			return !why;
		});
		const places = byPlace(fit);
		const differences = (kind, test = () => true) => places.filter((p) => p[kind] && test(p)).map((p) => p[kind].difference);
		const bands = [1, 2, 3, 4, 5].map((band) => ({
			band,
			meter: spread(differences('meter', (p) => p.band === band)),
			chart: spread(differences('chart', (p) => p.band === band))
		}));
		globe = {
			source,
			observations: observations.length,
			leftOut: left,
			fit: fit.length,
			places: places.length,
			meter: spread(differences('meter')),
			chart: spread(differences('chart')),
			chartsBeyondModel: places.reduce((sum, p) => sum + p.chartsBeyondModel, 0),
			meterBefore2016: spread(differences('meter', (p) => p.years.every((y) => y <= 2015))),
			meterAfter2015: spread(differences('meter', (p) => p.years.every((y) => y > 2015))),
			bands,
			byPlace: places.toSorted((a, b) => a.atlas - b.atlas)
		};
	}

	const out = {
		about: 'Made by scripts/darkness-check.mjs. Differences are observed minus expected: positive means darker than the model says. Never read by the app.',
		region,
		globeAtNight: globe,
		visits: seen
	};
	await writeFile(new URL(`research/generated/${region}/darkness-comparison.json`, root), `${JSON.stringify(out, null, '\t')}\n`);
	const line = (s) => (s ? `${s.middle.toFixed(2)} (middle half ${s.low.toFixed(2)} to ${s.high.toFixed(2)}, ${s.places} places)` : 'none');
	console.log(`${region}: ${globe ? `${globe.fit} of ${globe.observations} observations fit, at ${globe.places} places` : 'no Globe at Night file'}`);
	if (globe) console.log(`  sky meter, observed minus expected: ${line(globe.meter)}\n  charts, observed minus expected: ${line(globe.chart)}`);
	console.log(`  visits with the Milky Way recorded: ${seen.length}`);
}
