// Rebuilds src/content/stars.json and src/content/towns.json from their original sources.
// Run only when they need to change: npm run content   (needs `unzip`)
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const get = async (url) => {
	const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (!response.ok) throw new Error(`${response.status} from ${url}`);
	return response;
};
const save = (name, rows) =>
	writeFile(new URL(`../src/content/${name}`, import.meta.url), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
const round = (n, places) => Number(Number(n).toFixed(places));

// Stars bright enough to see from a town or its outskirts.
// d3-celestial by Olaf Frohn, BSD-3-Clause. See docs/licences/d3-celestial.txt
const FAINTEST = 4.2;
const catalogue = await (await get('https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/stars.6.json')).json();
const stars = catalogue.features
	.filter((star) => Number(star.properties.mag) <= FAINTEST)
	.map(({ id, properties, geometry }) => [
		id, // Hipparcos number
		round((geometry.coordinates[0] + 360) % 360, 4), // right ascension, degrees, year-2000 reference
		round(geometry.coordinates[1], 4), // declination, degrees
		round(properties.mag, 2), // brightness, lower is brighter
		round(properties.bv || 0.5, 2) // colour, from blue (below 0) to orange-red (above 1.4)
	])
	.sort((a, b) => a[3] - b[3]);

// Indian towns of at least 15,000 people. GeoNames, CC BY 4.0.
const formerNames = {
	Bengaluru: 'Bangalore', Mysuru: 'Mysore', Mumbai: 'Bombay', Kolkata: 'Calcutta', Chennai: 'Madras',
	Pune: 'Poona', Vadodara: 'Baroda', Gurugram: 'Gurgaon', Prayagraj: 'Allahabad', Varanasi: 'Banaras',
	Thiruvananthapuram: 'Trivandrum', Kochi: 'Cochin', Kozhikode: 'Calicut', Puducherry: 'Pondicherry',
	Mangaluru: 'Mangalore', Belagavi: 'Belgaum', Hubballi: 'Hubli', Shivamogga: 'Shimoga', Kalaburagi: 'Gulbarga'
};
const folder = await mkdtemp(join(tmpdir(), 'cosmos-'));
const zip = join(folder, 'cities.zip');
await writeFile(zip, Buffer.from(await (await get('https://download.geonames.org/export/dump/cities5000.zip')).arrayBuffer()));
const rows = execFileSync('unzip', ['-p', zip, 'cities5000.txt'], { encoding: 'utf8', maxBuffer: 2 ** 27 }).split('\n');
await rm(folder, { recursive: true });

const states = new Map(
	(await (await get('https://download.geonames.org/export/dump/admin1CodesASCII.txt')).text())
		.split('\n')
		.map((line) => line.split('\t'))
		.map(([code, , plainName]) => [code, plainName])
);
const unusedNames = new Set(Object.keys(formerNames));
const towns = rows
	.map((line) => line.split('\t'))
	.filter((t) => t[8] === 'IN' && t[6] === 'P' && t[7] !== 'PPLX' && Number(t[14]) >= 15_000)
	.sort((a, b) => b[14] - a[14])
	.map((t) => {
		const [id, name, , alternates] = t;
		const state = states.get(`IN.${t[10]}`);
		if (!state) throw new Error(`No state for ${name}`);
		const former = unusedNames.delete(name) ? formerNames[name] : undefined;
		if (former && !alternates.includes(former)) throw new Error(`${former} is not a known name for ${name}`);
		return [Number(id), name, state, round(t[4], 3), round(t[5], 3), ...(former ? [former] : [])];
	});
if (unusedNames.size) throw new Error(`Not found: ${[...unusedNames]}`);

await save('stars.json', stars);
await save('towns.json', towns);
console.log(`Saved ${stars.length} stars and ${towns.length} towns.`);
