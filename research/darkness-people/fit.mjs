// Sets the people model's two numbers and tests it against Globe at Night (docs/reports/darkness-people.md).
// node research/darkness-people/fit.mjs <values.json from values.py> research/generated/darkness-people.json
//
// 1. PEOPLE_SHARE: at the middle of the places where observers reported a star chart on a dark, moonless night,
//    people and satellite light count equally.
// 2. SCALE: the middle of the sky-meter readings on dark, moonless nights matches the model.
// 3. The fair test: how well each map ranks places by the stars observers saw, with 95% ranges from resampling places.
import { readFileSync, writeFileSync } from 'node:fs';
import { faintestStar, BRIGHTEST } from '../../src/lib/planner/darkness.ts';
import { PLAN_RULES } from '../../src/lib/planner/rules.ts';

const { naturalSky, fieldFactor } = PLAN_RULES.darkness;
const [, , input, output] = process.argv;
const all = JSON.parse(readFileSync(input, 'utf8'));
const dark = all.filter((o) => o.sun < -18 && o.moon < 0);

const median = (xs) => {
	const s = xs.toSorted((a, b) => a - b);
	return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const ranks = (xs) => {
	const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
	const r = new Array(xs.length);
	for (let i = 0; i < order.length; ) {
		let j = i;
		while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
		for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2;
		i = j + 1;
	}
	return r;
};
const pearson = (a, b) => {
	const ma = a.reduce((s, x) => s + x, 0) / a.length;
	const mb = b.reduce((s, x) => s + x, 0) / b.length;
	let n = 0, da = 0, db = 0;
	for (let i = 0; i < a.length; i++) {
		n += (a[i] - ma) * (b[i] - mb);
		da += (a[i] - ma) ** 2;
		db += (b[i] - mb) ** 2;
	}
	return n / Math.sqrt(da * db);
};
const spearman = (a, b) => pearson(ranks(a), ranks(b));
let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const range = (xs) => {
	const s = xs.toSorted((a, b) => a - b);
	return [s[Math.floor(0.025 * s.length)], s[Math.floor(0.975 * s.length)]];
};
const round = (x, d = 3) => Number(x.toFixed(d));
/** mcd/m² to magnitudes per square arcsecond, as a sky meter reads. */
const toMag = (mcd) => -2.5 * Math.log10(mcd / 1000 / 108000);

// Places: sightings within about 1 km and the same era are one place, judged by the middle of what was seen there.
function places(list, era, kind) {
	const found = new Map();
	for (const o of list.filter((o) => o[kind] !== null && era(o.year))) {
		const key = `${o.lat.toFixed(2)},${o.lon.toFixed(2)}`;
		const p = found.get(key) ?? { seen: [], o };
		p.seen.push(o[kind]);
		found.set(key, p);
	}
	return [...found.values()].map(({ seen, o }) => ({ ...o, seen: median(seen) }));
}

// 1. The people share.
const chartPlaces = places(dark, () => true, 'chart');
const PEOPLE_SHARE = median(chartPlaces.map((p) => p.light)) / median(chartPlaces.map((p) => p.people));

// 2. The scale, from the sky-meter readings: the middle reading matches.
const meters = dark.filter((o) => o.meter !== null);
const raw = (o) => o.light + PEOPLE_SHARE * o.people;
function scaleFor(readings, f) {
	let low = -20, high = 20; // log10 of the scale
	for (let i = 0; i < 100; i++) {
		const mid = (low + high) / 2;
		const miss = median(readings.map((o) => o.meter - toMag(10 ** mid * f(o) + naturalSky)));
		if (miss > 0) high = mid; // the model is too bright: scale down
		else low = mid;
	}
	return 10 ** ((low + high) / 2);
}
const SCALE = scaleFor(meters, raw);
const LIGHT_SCALE = scaleFor(meters, (o) => o.light);
const scaleBoots = Array.from({ length: 2000 }, () => {
	const pick = meters.map(() => meters[Math.floor(rand() * meters.length)]);
	return 2.5 * Math.log10(scaleFor(pick, raw) / SCALE);
});

for (const o of all) {
	o.people2026 = SCALE * raw(o);
	o.lightOnly = LIGHT_SCALE * o.light;
}

// 3. The fair test.
const MODELS = {
	people2026: 'People and light, typical haze (new)',
	lightOnly: 'Light only, typical haze',
	glow2025: '2025 sky glow (the app now)',
	hotham2025: "Hotham's rule, 2025 light (the app now)",
	atlas2015: '2015 atlas'
};
const ERAS = { 'all years': () => true, '2006 to 2016': (y) => y <= 2016, '2019 to 2025': (y) => y >= 2019 };
const results = {};
for (const [era, inEra] of Object.entries(ERAS)) {
	const list = places(dark, inEra, 'chart').filter((p) => Object.keys(MODELS).every((id) => p[id] + naturalSky <= BRIGHTEST));
	const seen = list.map((p) => p.seen);
	const pred = Object.fromEntries(Object.keys(MODELS).map((id) => [id, list.map((p) => faintestStar((p[id] + naturalSky) / 1000, fieldFactor))]));
	results[era] = { places: list.length, models: {} };
	for (const id of Object.keys(MODELS)) {
		const boots = { rho: [], gain: [] };
		for (let b = 0; b < 2000; b++) {
			const pick = list.map(() => Math.floor(rand() * list.length));
			const s = pick.map((i) => seen[i]);
			const r = spearman(pick.map((i) => pred[id][i]), s);
			boots.rho.push(r);
			boots.gain.push(r - spearman(pick.map((i) => pred.glow2025[i]), s));
		}
		results[era].models[id] = {
			rankAgreement: round(spearman(pred[id], seen), 2),
			range: range(boots.rho).map((x) => round(x, 2)),
			gainOver2025Glow: id === 'glow2025' ? null : round(median(boots.gain), 2),
			gainRange: id === 'glow2025' ? null : range(boots.gain).map((x) => round(x, 2))
		};
	}
}
const meterCheck = Object.fromEntries(
	Object.keys(MODELS).map((id) => {
		const miss = meters.map((o) => o.meter - toMag(o[id] + naturalSky));
		const m = median(miss);
		return [id, { medianMeterMinusModel: round(m, 2), spread: round(median(miss.map((x) => Math.abs(x - m))), 2) }];
	})
);

const summary = {
	about: 'Made by research/darkness-people/fit.mjs from Globe at Night (CC BY 4.0) in the six states. No positions. docs/reports/darkness-people.md explains it.',
	sightings: all.length,
	darkMoonless: dark.length,
	chartPlaces: chartPlaces.length,
	meterReadings: meters.length,
	PEOPLE_SHARE: Number(PEOPLE_SHARE.toPrecision(4)),
	SCALE: Number(SCALE.toPrecision(4)),
	scaleRangeMagnitudes: range(scaleBoots).map((x) => round(x, 2)),
	medianTypicalHaze: round(median(all.map((o) => o.aod)), 2),
	results,
	meterCheck
};
writeFileSync(output, JSON.stringify(summary, null, 1) + '\n');
console.log(`PEOPLE_SHARE = ${summary.PEOPLE_SHARE}   SCALE = ${summary.SCALE}   (scale's 95% range ${summary.scaleRangeMagnitudes.join(' to ')} magnitudes, from ${meters.length} meter readings)`);
for (const [era, r] of Object.entries(results)) {
	console.log(`\n${era}: ${r.places} places`);
	for (const [id, m] of Object.entries(r.models))
		console.log(`  ${MODELS[id].padEnd(42)} ${m.rankAgreement.toFixed(2)} (${m.range.join(' to ')})   ${m.gainOver2025Glow === null ? '' : `gain ${m.gainOver2025Glow >= 0 ? '+' : ''}${m.gainOver2025Glow} (${m.gainRange.join(' to ')})`}`);
}
console.log('\nsky meters, median meter minus model (mag/arcsec²):', Object.entries(meterCheck).map(([id, m]) => `${id} ${m.medianMeterMinusModel}`).join(', '));
