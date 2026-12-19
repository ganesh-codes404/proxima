// Saves reference positions from NASA JPL Horizons for the tests to compare against.
// Run only when the reference needs to change:
//   JPL_CONTACT="how to reach you" npm run fixtures
//
// JPL's fair-use policy asks for contact details and one request at a time:
// https://ssd-api.jpl.nasa.gov/ . The contact is sent to JPL and never saved.
import { writeFile } from 'node:fs/promises';

const contact = process.env.JPL_CONTACT;
if (!contact) {
	console.error('Set JPL_CONTACT first. JPL asks automated clients to say how to reach them.');
	process.exit(1);
}

const places = [
	{ name: 'Hyderabad', lat: 17.385, lon: 78.4867 },
	{ name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
	{ name: 'Delhi', lat: 28.6139, lon: 77.209 }
];
const bodies = { Sun: 10, Moon: 301, Mercury: 199, Venus: 299, Mars: 499, Jupiter: 599, Saturn: 699 };
const times = [
	'2026-12-19 15:30',
	'2027-01-04 00:00',
	'2027-05-06 22:00',
	'2027-08-02 11:17',
	'2027-08-12 20:00',
	'2028-02-29 16:00'
];
// Noon to noon, India time, in winter and in summer.
const nights = ['2026-12-19', '2027-05-28'];
const stepMinutes = 10;

async function horizons(bodyId, place, extra) {
	const query = new URLSearchParams({
		format: 'text',
		COMMAND: `'${bodyId}'`,
		OBJ_DATA: "'NO'",
		EPHEM_TYPE: "'OBSERVER'",
		CENTER: "'coord@399'",
		COORD_TYPE: "'GEODETIC'",
		SITE_COORD: `'${place.lon},${place.lat},0'`,
		CSV_FORMAT: "'YES'",
		...extra
	});
	const response = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${query}`, {
		headers: { 'User-Agent': `cosmos-tests/0.1 (contact: ${contact})` },
		signal: AbortSignal.timeout(30_000)
	});
	const text = await response.text();
	const table = text.split('$$SOE')[1]?.split('$$EOE')[0];
	if (!response.ok || !table) throw new Error(`JPL request failed: ${text.slice(-300)}`);
	// Columns: time, two sky-condition flags, then the requested numbers.
	return table
		.trim()
		.split('\n')
		.map((row) => row.split(',').slice(3).map(Number));
}

const positions = [];
for (const [body, id] of Object.entries(bodies)) {
	for (const place of places) {
		const rows = await horizons(id, place, {
			TLIST: times.map((t) => `'${t}'`).join(' '),
			TLIST_TYPE: "'CAL'",
			QUANTITIES: "'4,10'"
		});
		rows.forEach(([azimuth, altitude, litPct], i) =>
			positions.push({ body, place: place.name, time: times[i].replace(' ', 'T') + 'Z', azimuth, altitude, litPct })
		);
	}
}

const tracks = [];
for (const night of nights) {
	for (const place of places) {
		for (const body of ['Sun', 'Moon']) {
			const start = new Date(`${night}T06:30:00Z`);
			const stop = new Date(start.getTime() + 24 * 3_600_000);
			const stamp = (d) => `'${d.toISOString().slice(0, 16).replace('T', ' ')}'`;
			const rows = await horizons(bodies[body], place, {
				START_TIME: stamp(start),
				STOP_TIME: stamp(stop),
				STEP_SIZE: `'${stepMinutes}m'`,
				QUANTITIES: "'4'"
			});
			tracks.push({
				body,
				place: place.name,
				night,
				start: start.toISOString(),
				stepMinutes,
				altitudes: rows.map((row) => Number(row[1].toFixed(4)))
			});
		}
	}
}

const numbersOk = positions.every((p) => Number.isFinite(p.altitude) && Number.isFinite(p.azimuth));
if (!numbersOk || tracks.some((t) => t.altitudes.length !== 145 || !t.altitudes.every(Number.isFinite))) {
	throw new Error('JPL returned something unexpected. Nothing was saved.');
}

const source = 'NASA JPL Horizons, https://ssd.jpl.nasa.gov/horizons/';
const json = JSON.stringify({ source, places, positions, tracks });
await writeFile(new URL('../tests/fixtures/jpl.json', import.meta.url), json.replaceAll('{"body"', '\n{"body"') + '\n');
console.log(`Saved ${positions.length} positions and ${tracks.length} tracks.`);
