import { describe, expect, test } from 'vitest';
import starCounts from '#content/star-counts.json' with { type: 'json' };
import starRows from '#content/stars.json' with { type: 'json' };
import { BAND_ENDS, NATURAL_SKY } from '#lib/map/glow.ts';
import {
	airmass,
	BRIGHTEST,
	darknessLevel,
	darknessMoment,
	faintestStar,
	moonlight,
	moonlightOverhead,
	NANOLAMBERT,
	skyMagnitude,
	starsBrighterThan,
	starShare
} from '#lib/planner/darkness.ts';
import { PLAN_RULES } from '#lib/planner/rules.ts';
import { atlas } from './fixtures/invented-world.ts';

// The darkness models against the numbers published with them (docs/PLANNING_ENGINE.md, section 14).

describe('the natural sky', () => {
	test("is the atlas's own figure, 0.174 mcd/m², which is 22.0 magnitudes per square arcsecond", () => {
		expect(PLAN_RULES.darkness.naturalSky).toBe(NATURAL_SKY);
		expect(skyMagnitude(NATURAL_SKY)).toBeCloseTo(22.0, 10);
		expect(starShare(NATURAL_SKY)).toBe(1);
	});
	test("agrees with Krisciunas and Schaefer's 22.0 magnitudes, 54.0 nanolamberts, to within 2%", () => {
		const nanolamberts = 34.08 * Math.exp(20.7233 - 0.92104 * 22.0); // their equation 1
		expect(nanolamberts).toBeCloseTo(54.0, 0);
		expect(Math.abs(nanolamberts * NANOLAMBERT - NATURAL_SKY) / NATURAL_SKY).toBeLessThan(0.02);
	});
});

describe('Krisciunas and Schaefer 1991, table 2', () => {
	// Moon 60° from the zenith, k = 0.172, a dark sky of 79.0 nL. The sky positions lie on the great circle through
	// the Moon and the zenith, so 60° away is the zenith and 120° is as far below it on the other side.
	const table: [phaseAngle: number, cells: [nanolamberts: number, change: number][]][] = [
		[30, [[7216, -4.48], [1160, -2.87], [530, -2.22], [437, -1.93], [818, -2.16]]],
		[60, [[3364, -3.67], [541, -2.13], [247, -1.54], [204, -1.3], [381, -1.49]]],
		[90, [[1351, -2.73], [217, -1.35], [99, -0.88], [82, -0.71], [153, -0.85]]],
		[120, [[391, -1.58], [63, -0.58], [29, -0.34], [24, -0.26], [44, -0.32]]]
	];
	const separations = [5, 30, 60, 90, 120];
	const k = 0.172;
	const darkSky = (zenith: number) => 79.0 * 10 ** (-0.4 * k * (airmass(zenith) - 1)) * airmass(zenith); // equation 2

	for (const [phaseAngle, cells] of table) {
		test.each(cells.map((cell, i) => [separations[i]!, ...cell]))(`phase angle ${phaseAngle}°, %i° from the Moon: %f nL, %f mag`, (separation, published, change) => {
			const skyZenith = Math.abs(60 - separation);
			const nanolamberts = moonlight({ phaseAngle, separation, moonZenith: 60, skyZenith, extinction: k });
			// The table gives whole nanolamberts, so its smallest cells carry up to half a unit of rounding.
			expect(Math.abs(nanolamberts - published)).toBeLessThan(Math.max(0.01 * published, 0.5));
			const brighter = -2.5 * Math.log10((nanolamberts + darkSky(skyZenith)) / darkSky(skyZenith)); // equation 22
			expect(brighter).toBeCloseTo(change, 1);
			expect(Math.abs(brighter - change)).toBeLessThan(0.015);
		});
	}

	test('there is no moonlight while the Moon is down, and more of it the fuller the Moon', () => {
		expect(moonlightOverhead({ altitude: -1, lit: 1 })).toBe(0);
		const lit = [0.1, 0.3, 0.5, 0.7, 0.9, 1].map((share) => moonlightOverhead({ altitude: 50, lit: share }));
		expect(lit).toEqual(lit.toSorted((a, b) => a - b));
	});
});

describe("Crumey 2014, checked against the paper", () => {
	const cdPerM2 = (magnitudes: number) => 1.08e5 * 10 ** (-0.4 * magnitudes);

	test('his worked example: 2 × 10⁻⁴ cd/m² gives 6.93 − 2.5 log F', () => {
		for (const field of [1, 1.4, 2, 2.4]) expect(faintestStar(2e-4, field)).toBeCloseTo(6.93 - 2.5 * Math.log10(field), 2);
	});
	test('his equation 54 agrees to 0.01 between 20 and 22 magnitudes per square arcsecond', () => {
		for (let mu = 20; mu <= 22; mu += 0.1) expect(Math.abs(faintestStar(cdPerM2(mu), 1) - (0.3834 * mu - 1.44))).toBeLessThan(0.011);
	});
	test('his equation 55 agrees to 0.04 between 21 and 25', () => {
		for (let mu = 21; mu <= 25; mu += 0.1) expect(Math.abs(faintestStar(cdPerM2(mu), 1) - (0.426 * mu - 2.365))).toBeLessThan(0.041);
	});
	test('F = 2 under a natural sky gives about 6.2, inside his 6.0 to 6.6 for F from 2.4 to 1.4', () => {
		const natural = faintestStar(NATURAL_SKY * 1e-3, 2);
		expect(natural).toBeGreaterThan(6.15);
		expect(natural).toBeLessThan(6.3);
	});
	test('the model stops at 18.9 magnitudes per square arcsecond, as his approximations do', () => {
		expect(skyMagnitude(BRIGHTEST)).toBeCloseTo(18.9, 10);
		expect(starShare(BRIGHTEST * 1.01)).toBeNull();
	});
});

describe('star counts', () => {
	test('only rise as the limit gets fainter', () => {
		let last = -1;
		for (let magnitude = -2; magnitude <= 8.5; magnitude += 0.01) {
			const count = starsBrighterThan(magnitude);
			expect(count).toBeGreaterThanOrEqual(last);
			last = count;
		}
		expect(starCounts.counts).toEqual(starCounts.counts.toSorted((a, b) => a - b));
	});
	test("match the app's own catalogue: 632 stars to magnitude 4.2", () => {
		expect(starsBrighterThan(4.2)).toBe(starRows.length);
		expect(starsBrighterThan(6.5)).toBe(8874);
	});
});

describe('the darkness factor', () => {
	test('a darker sky never lowers it, with or without the Moon', () => {
		const moons = [null, { altitude: 10, lit: 0.3 }, { altitude: 45, lit: 0.7 }, { altitude: 80, lit: 1 }];
		for (const moon of moons) {
			let last = { low: 2, high: 2 };
			for (let town = 0; town <= 5; town += 0.01) {
				const { withMoon } = darknessMoment(atlas(town), moon);
				expect(withMoon.low).toBeLessThanOrEqual(last.low + 1e-12);
				expect(withMoon.high).toBeLessThanOrEqual(last.high + 1e-12);
				expect(withMoon.low).toBeLessThanOrEqual(withMoon.high);
				last = withMoon;
			}
		}
	});
	test('an unknown town light runs from nothing to the best case', () => {
		const { withMoon } = darknessMoment(null, null);
		expect(withMoon).toEqual({ low: 0, high: 1 });
	});
	test('the growth since 2014 is already in the 2025 sky glow, so its record never counts it twice', () => {
		const plain = darknessMoment(atlas(0.05), null);
		const grown = darknessMoment(atlas(0.05, { fromYear: 2014, toYear: 2025, ratio: 2, coverage: 1, verdict: 'may-have-brightened' }), null);
		expect(grown.withMoon).toEqual(plain.withMoon);
		expect(grown.moonless).toEqual(plain.moonless);
	});
	test('two models of town light are the two ends of the range, whichever is the brighter', () => {
		const one = darknessMoment(atlas(0.05), null).moonless;
		const two = darknessMoment(atlas(0.05, null, 0.4), null).moonless;
		const swapped = darknessMoment(atlas(0.4, null, 0.05), null).moonless;
		expect(one.low).toBe(one.high);
		expect(two).toEqual(swapped);
		expect(two.high).toBeCloseTo(one.high, 12);
		expect(two.low).toBeCloseTo(darknessMoment(atlas(0.4), null).moonless.low, 12);
		expect(two.low).toBeLessThan(two.high);
	});
	test("the words follow the more cautious model, so a second model can only make them plainer", () => {
		const level = (town: number, second: number | null) => darknessLevel(darknessMoment(atlas(town, null, second), null).moonless.low);
		expect(level(0.05, null)).toBe('excellent');
		expect(level(0.05, 0.3)).toBe('good');
		expect(level(0.05, 1.5)).toBe('some-glow');
		expect(level(0.05, 0.01)).toBe('excellent');
	});
	test('past the brightest sky the model covers, the low end is nothing', () => {
		expect(darknessMoment(atlas(10), null).withMoon.low).toBe(0);
	});
	test('the words sit at the edges of the atlas levels: 1 and 2 excellent, 3 good, 4 some glow, 5 bright', () => {
		const at = (town: number) => starShare(NATURAL_SKY + town)!;
		expect(at(BAND_ENDS[1]!)).toBeCloseTo(PLAN_RULES.darkness.excellent, 2);
		expect(at(BAND_ENDS[2]!)).toBeCloseTo(PLAN_RULES.darkness.good, 2);
		expect(starShare(BRIGHTEST)!).toBeCloseTo(PLAN_RULES.darkness.someGlow, 2);
		const level = (town: number) => darknessLevel(darknessMoment(atlas(town), null).moonless.low);
		expect([0.005, 0.05, 0.3, 1.5, 4].map(level)).toEqual(['excellent', 'excellent', 'good', 'some-glow', 'bright']);
	});
});
