// Rebuilds src/content/star-counts.json: how many stars in the whole sky are at least as bright as each
// magnitude, in steps of 0.1. The planner divides two of these counts to say how much of a truly dark sky a
// place shows (docs/PLANNING_ENGINE.md, section 4). Run only when the source changes: npm run star-counts
//
// d3-celestial by Olaf Frohn, BSD-3-Clause, see docs/licences/d3-celestial.txt. Its stars.8.json comes from
// the Hipparcos catalogue, which is complete to about magnitude 7.3 over the whole sky and patchy beyond.
// The planner never needs counts fainter than about 6.6.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const URL_ = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/stars.8.json';
const STEP = 0.1;
const FROM = -1.5;
const TO = 8;

const response = await fetch(URL_, { signal: AbortSignal.timeout(60_000) });
if (!response.ok) throw new Error(`${response.status} from ${URL_}`);
const bytes = Buffer.from(await response.arrayBuffer());
const magnitudes = JSON.parse(bytes.toString('utf8'))
	.features.map(({ properties }) => Number(properties.mag))
	.filter(Number.isFinite)
	.sort((a, b) => a - b);

const steps = Math.round((TO - FROM) / STEP);
const counts = [];
let i = 0;
for (let k = 0; k <= steps; k++) {
	const limit = Number((FROM + k * STEP).toFixed(1));
	while (i < magnitudes.length && magnitudes[i] <= limit + 1e-9) i++;
	counts.push(i);
}

const table = {
	about: 'Made by scripts/build-star-counts.mjs. Do not edit by hand.',
	source: URL_,
	licence: 'BSD-3-Clause, d3-celestial by Olaf Frohn',
	checksum: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
	retrieved: new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), // India's date
	completeTo: 7.3,
	from: FROM,
	step: STEP,
	counts
};
// Sixteen counts to a line, so a change shows plainly in a diff.
const rows = [];
for (let k = 0; k < counts.length; k += 16) rows.push(`\t\t${counts.slice(k, k + 16).join(', ')}`);
const head = JSON.stringify({ ...table, counts: [] }, null, '\t').replace('"counts": []', `"counts": [\n${rows.join(',\n')}\n\t]`);
await writeFile(new URL('../src/content/star-counts.json', import.meta.url), `${head}\n`);
console.log(`Counted ${magnitudes.length} stars, faintest ${magnitudes.at(-1)}, into ${counts.length} steps.`);
