// Rebuilds src/content/clear-nights.json: how often the sky is clear, for each month, across India.
// Run only to add newer years: npm run clear-nights   (takes a few minutes)
//
// Source: NASA POWER hourly cloud amount, seen by satellite (CERES SYN1deg). Free to use, credit requested.
import { readFile, writeFile } from 'node:fs/promises';

const [FIRST_YEAR, LAST_YEAR] = [2021, 2025];
const CLEAR = 30; // percent of cloud or less, the same cut-off as tonight's verdict
const WINDOWS = {
	evening: [15, 16, 17, 18], // UTC hours covering 8:30 pm to 12:30 am in India
	'before dawn': [21, 22, 23] // 2:30 am to 5:30 am
};

const towns = JSON.parse(await readFile(new URL('../src/content/towns.json', import.meta.url), 'utf8'));
// The satellite data comes in squares of one degree, about 110 km.
const squares = [...new Set(towns.map(([, , , lat, lon]) => `${Math.floor(lat)},${Math.floor(lon)}`))].toSorted();

async function cloud(square, attempt = 1) {
	const [lat, lon] = square.split(',').map((n) => Number(n) + 0.5);
	const url =
		`https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=CLOUD_AMT&community=RE&format=JSON&time-standard=UTC` +
		`&latitude=${lat}&longitude=${lon}&start=${FIRST_YEAR}0101&end=${LAST_YEAR}1231`;
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
		if (!response.ok) throw new Error(`${response.status}`);
		return (await response.json()).properties.parameter.CLOUD_AMT;
	} catch (error) {
		if (attempt === 4) throw new Error(`${square}: ${error.message}`);
		await new Promise((resolve) => setTimeout(resolve, attempt * 5_000));
		return cloud(square, attempt + 1);
	}
}

function clearShare(hourly, hours) {
	const months = Array.from({ length: 12 }, () => ({ clear: 0, nights: 0 }));
	for (let day = Date.UTC(FIRST_YEAR, 0, 1); day <= Date.UTC(LAST_YEAR, 11, 31); day += 86_400_000) {
		const date = new Date(day).toISOString().slice(0, 10).replaceAll('-', '');
		const values = hours.map((hour) => hourly[date + String(hour).padStart(2, '0')]);
		if (values.some((value) => !(value >= 0))) continue; // NASA marks gaps with -999
		const month = months[Number(date.slice(4, 6)) - 1];
		month.nights++;
		if (values.reduce((a, b) => a + b) / values.length <= CLEAR) month.clear++;
	}
	return months.map(({ clear, nights }) => {
		if (nights < 100) throw new Error('Too many gaps');
		return Math.round((100 * clear) / nights);
	});
}

const result = {};
const queue = [...squares];
// NASA asks for light use, so only three requests run at once.
await Promise.all(
	Array.from({ length: 3 }, async () => {
		for (let square = queue.shift(); square; square = queue.shift()) {
			const hourly = await cloud(square);
			result[square] = Object.values(WINDOWS).map((hours) => clearShare(hourly, hours));
			if (queue.length % 50 === 0) console.log(`${queue.length} squares to go`);
		}
	})
);
const lines = squares.map((square) => `${JSON.stringify(square)}:${JSON.stringify(result[square])}`);
await writeFile(new URL('../src/content/clear-nights.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
console.log(`Saved ${squares.length} squares.`);
