// Adds the Sun's and Moon's altitude, and the Moon's lit share, to each observation, with the app's own engine.
import { readFileSync, writeFileSync } from 'node:fs';
import { position } from '/Users/ganeshk/cosmos/src/lib/sky/engine.ts';

const [, , input, output] = process.argv;
const data = JSON.parse(readFileSync(input, 'utf8'));
for (const o of data.observations) {
	const at = { lat: o.lat, lon: o.lon };
	const time = new Date(o.ut.replace('Z', ':00Z'));
	const [sun, moon] = [position('Sun', at, time), position('Moon', at, time)];
	o.sun = Math.round(sun.altitude * 10) / 10;
	o.moon = Math.round(moon.altitude * 10) / 10;
	o.lit = Math.round(moon.lit * 100) / 100;
}
writeFileSync(output, JSON.stringify(data));
console.log(data.observations.length, 'with Sun and Moon');
