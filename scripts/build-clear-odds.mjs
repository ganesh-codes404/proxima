// Builds src/content/clear-odds.json: how often the sky is clear at night, through the year, across India.
// Run when a new year of satellite data is out: npm run clear-odds   (takes a few minutes; answers are cached)
//
// Source: NASA POWER hourly cloud amount, seen by satellite (CERES SYN1deg), free to use with credit.
//
// Why these choices (docs/reports/forecast-confidence.md):
// - From 2017: the record steps at some squares in 2017 and 2018, when the geostationary satellite over the Indian
//   Ocean changed (Meteosat-7 to Meteosat-8). At one square in the Western Ghats clear nights jump from 30% to 50%.
//   Years before the step are not comparable, so they are left out.
// - A 31-day window around each date, not calendar months: it predicts a held-out year best (Brier score 0.143,
//   against 0.145 for months over the same years and 0.148 for the months of 2021 to 2025 that the app used before).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const FIRST_YEAR = 2017;
const LAST_YEAR = 2025;
const CLEAR = 30; // percent of cloud or less, the same cut-off as tonight's verdict
const HALF_WIDTH = 15; // days either side of a date
const POINTS = 24; // values through the year, every 365/24 days, read in between by straight lines
const WINDOWS = {
	evening: [15, 16, 17, 18], // UTC hours covering 8:30 pm to 12:30 am in India
	beforeDawn: [21, 22, 23] // 2:30 am to 5:30 am
};
const CACHE = new URL('../pipeline/cache/clear-odds/', import.meta.url);

const towns = JSON.parse(await readFile(new URL('../src/content/towns.json', import.meta.url), 'utf8'));
// The satellite data comes in squares of one degree, about 110 km: every square with a listed town.
const squares = [...new Set(towns.map(([, , , lat, lon]) => `${Math.floor(lat)},${Math.floor(lon)}`))].toSorted();

async function cloud(square, attempt = 1) {
	const file = new URL(`${square}_${FIRST_YEAR}_${LAST_YEAR}.json`, CACHE);
	if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
	const [lat, lon] = square.split(',').map((n) => Number(n) + 0.5);
	const url =
		`https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=CLOUD_AMT&community=RE&format=JSON&time-standard=UTC` +
		`&latitude=${lat}&longitude=${lon}&start=${FIRST_YEAR}0101&end=${LAST_YEAR}1231`;
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
		if (!response.ok) throw new Error(`${response.status}`);
		const values = (await response.json()).properties.parameter.CLOUD_AMT;
		await writeFile(file, JSON.stringify(values));
		return values;
	} catch (error) {
		if (attempt === 4) throw new Error(`${square}: ${error.message}`);
		await new Promise((resolve) => setTimeout(resolve, attempt * 5_000));
		return cloud(square, attempt + 1);
	}
}

/** The day of the year, 0 to 364: 31 December of a leap year counts as 30 December. */
const dayOfYear = (time) => Math.min(364, Math.floor((time - Date.UTC(new Date(time).getUTCFullYear(), 0, 1)) / 86_400_000));

/** The share of clear nights around each of the year's points, in percent, from a window of 31 days. */
function clearThroughYear(hourly, hours) {
	const clear = new Float64Array(365);
	const nights = new Float64Array(365);
	for (let day = Date.UTC(FIRST_YEAR, 0, 1); day <= Date.UTC(LAST_YEAR, 11, 31); day += 86_400_000) {
		const date = new Date(day).toISOString().slice(0, 10).replaceAll('-', '');
		const values = hours.map((hour) => hourly[date + String(hour).padStart(2, '0')]);
		if (values.some((value) => !(value >= 0))) continue; // NASA marks gaps with -999
		const d = dayOfYear(day);
		nights[d]++;
		if (values.reduce((a, b) => a + b) / values.length <= CLEAR) clear[d]++;
	}
	return Array.from({ length: POINTS }, (_, i) => {
		const middle = Math.round((i + 0.5) * (365 / POINTS));
		let c = 0;
		let n = 0;
		for (let offset = -HALF_WIDTH; offset <= HALF_WIDTH; offset++) {
			const d = (middle + offset + 365) % 365;
			c += clear[d];
			n += nights[d];
		}
		if (n < 150) throw new Error('Too many gaps');
		return Math.round((100 * c) / n);
	});
}

await mkdir(CACHE, { recursive: true });
const result = {};
const queue = [...squares];
// NASA asks for light use, so only three requests run at once.
await Promise.all(
	Array.from({ length: 3 }, async () => {
		for (let square = queue.shift(); square; square = queue.shift()) {
			const hourly = await cloud(square);
			result[square] = Object.values(WINDOWS).map((hours) => clearThroughYear(hourly, hours));
			if (queue.length % 50 === 0) console.log(`${queue.length} squares to go`);
		}
	})
);

const sorted = Object.fromEntries(Object.entries(result).toSorted(([a], [b]) => a.localeCompare(b)));
const lines = Object.entries(sorted).map(([square, rows]) => `${JSON.stringify(square)}:${JSON.stringify(rows)}`);
const about = {
	about: 'Made by scripts/build-clear-odds.mjs. Do not edit by hand.',
	source: `NASA POWER hourly cloud amount (CERES SYN1deg), ${FIRST_YEAR} to ${LAST_YEAR}, https://power.larc.nasa.gov/`,
	clearMeans: `${CLEAR}% of cloud or less, on average over the window`,
	windows: { evening: '8:30 pm to 12:30 am, India time', beforeDawn: '2:30 am to 5:30 am' },
	points: `${POINTS} values through the year: value i is the share of clear nights in the ${2 * HALF_WIDTH + 1} days around day round((i + 0.5) × 365 / ${POINTS}) of the year, counted from 0 on 1 January`,
	squares: 'Each key is the south-west corner of a one-degree square, "lat,lon". Each value is [evening, beforeDawn], percent.'
};
await writeFile(
	new URL('../src/content/clear-odds.json', import.meta.url),
	`{\n${Object.entries(about).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')},\n"data":{\n${lines.join(',\n')}\n}}\n`
);
console.log(`Wrote ${lines.length} squares, ${FIRST_YEAR} to ${LAST_YEAR}.`);
