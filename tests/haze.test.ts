import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import typicalFile from '#content/states/typical-haze.json' with { type: 'json' };
import { BAND_ENDS, NATURAL_SKY } from '#lib/map/glow.ts';
import { darknessMoment, extinctionOf, moonlightOverhead, starShare, townPenalty } from '#lib/planner/darkness.ts';
import { airAt, hourAt, indianMonth, typicalHaze } from '#lib/planner/haze.ts';
import { PLAN_RULES } from '#lib/planner/rules.ts';
import { sentences } from '#lib/planner/words.ts';
import { atlas } from './fixtures/invented-world.ts';

// Haze dims the stars themselves (approved 29 December 2026, docs/reports/darkness-haze.md).

const RULES = PLAN_RULES.darkness;
const HYDERABAD = { lat: 17.4, lon: 78.5 };
const december = new Date('2026-12-29T17:00:00Z');

describe('the night’s haze', () => {
	test('comes from the forecast when there is one, then the typical haze for the month, then an assumed value', () => {
		expect(airAt(HYDERABAD, december, 0.73)).toEqual({ haze: 0.73, source: 'forecast' });
		expect(airAt(HYDERABAD, december, null)).toEqual({ haze: typicalHaze(HYDERABAD, 12), source: 'typical' });
		expect(airAt({ lat: 51.5, lon: -0.1 }, december, undefined)).toEqual({ haze: RULES.assumedHaze, source: 'assumed' });
		expect(airAt(HYDERABAD, december, null, { start: true }).start).toBe(true);
	});

	test('typical haze covers all six states in every month, with values a real sky has', () => {
		for (let month = 1; month <= 12; month++) {
			for (let lat = 8.5; lat < 22; lat += 1) {
				for (let lon = 73.5; lon < 84.5; lon += 1) {
					const value = typicalHaze({ lat, lon }, month);
					if (value === null) continue; // the Arabian Sea and the Bay of Bengal
					expect(value).toBeGreaterThan(0);
					expect(value).toBeLessThan(2);
				}
			}
			for (const town of [HYDERABAD, { lat: 13.0, lon: 77.6 }, { lat: 19.1, lon: 72.9 }, { lat: 13.1, lon: 80.3 }, { lat: 10.0, lon: 76.3 }, { lat: 16.5, lon: 80.6 }]) {
				expect(typicalHaze(town, month), `${town.lat},${town.lon} in ${month}`).not.toBeNull();
			}
		}
		expect(typicalFile.grid.step).toBe(1);
	});

	test('is read for India’s own month and from the forecast hour that holds the moment', () => {
		expect(indianMonth(new Date('2026-12-31T19:00:00Z'))).toBe(1); // 12:30 am on 1 January in India
		const hours = [{ time: '2026-12-29T16:00:00Z', haze: 0.3 }, { time: '2026-12-29T17:00:00Z', haze: 0.5 }];
		expect(hourAt(hours, december)?.haze).toBe(0.5);
		expect(hourAt(hours, new Date('2026-12-29T18:00:00Z'))).toBeUndefined();
	});
});

describe('stars dimmed by the air', () => {
	test('a natural sky in clean air shows all its stars, and never more than all', () => {
		expect(starShare(NATURAL_SKY, extinctionOf({ haze: RULES.referenceHaze }))).toBeCloseTo(1, 10);
		expect(starShare(NATURAL_SKY, extinctionOf({ haze: 0 }))).toBe(1);
	});

	test('more haze always means fewer stars', () => {
		let last = 2;
		for (let haze = 0; haze <= 1.5; haze += 0.05) {
			const share = starShare(NATURAL_SKY + 0.05, extinctionOf({ haze }))!;
			expect(share).toBeLessThanOrEqual(last);
			last = share;
		}
		expect(starShare(NATURAL_SKY + 0.05, extinctionOf({ haze: 0.5 }))!).toBeLessThan(0.75 * starShare(NATURAL_SKY + 0.05, extinctionOf({ haze: 0.1 }))!);
	});

	test('k is the standard relation: 0.127 for clean air and 1.086 for each unit of haze, less above the ground around', () => {
		expect(extinctionOf({ haze: 0 })).toBeCloseTo(0.127, 10);
		expect(extinctionOf({ haze: 0.4 })).toBeCloseTo(0.127 + 1.086 * 0.4, 10);
		expect(extinctionOf({ haze: 0.4, aboveGround: 1500 })).toBeCloseTo(0.127 + 1.086 * 0.4 * Math.exp(-1), 10);
		expect(extinctionOf({ haze: 0.4, aboveGround: -200 })).toBeCloseTo(extinctionOf({ haze: 0.4 }), 10);
	});

	test('a place’s own darkness, on a moonless night, is the same whatever the haze, so its words never change', () => {
		const clear = darknessMoment(atlas(0.05), null, { haze: 0.05, source: 'forecast' });
		const hazy = darknessMoment(atlas(0.05), null, { haze: 0.9, source: 'forecast' });
		expect(hazy.moonless).toEqual(clear.moonless);
		expect(hazy.moonless).toEqual(darknessMoment(atlas(0.05), null).moonless);
		expect(hazy.withMoon.high).toBeLessThan(clear.withMoon.high);
		expect(hazy.air).toMatchObject({ haze: 0.9, source: 'forecast', dimming: extinctionOf({ haze: 0.9 }) });
	});

	test('the moonlight model takes the night’s own k', () => {
		const moon = { altitude: 40, lit: 0.8 };
		expect(moonlightOverhead(moon, extinctionOf({ haze: 0.6 }))).not.toBeCloseTo(moonlightOverhead(moon), 6);
		const hazyMoon = darknessMoment(atlas(0.05), moon, { haze: 0.6, source: 'forecast' });
		const sky = RULES.naturalSky + 0.05 + moonlightOverhead(moon, extinctionOf({ haze: 0.6 }));
		expect(hazyMoon.sky).toBeCloseTo(sky, 10);
	});
});

describe('the town penalty', () => {
	test('is the clean-air shortfall by atlas level, only where people start', () => {
		const levels = [0.005, 0.05, 0.3, 1.5, 4].map(townPenalty);
		expect(levels).toEqual(RULES.townPenalty);
		const air = { haze: 0.3, source: 'forecast' } as const;
		const travelling = darknessMoment(atlas(1.5), null, air);
		const starting = darknessMoment(atlas(1.5), null, { ...air, start: true });
		expect(starting.withMoon.high).toBeLessThan(travelling.withMoon.high);
		expect(starting.air!.dimming - travelling.air!.dimming).toBeCloseTo(townPenalty(1.5), 10);
		expect(townPenalty(BAND_ENDS[0]! / 2)).toBe(0);
	});

	test('rests on the research: Globe at Night places outside South Asia, in clean air', () => {
		const summary = JSON.parse(readFileSync(new URL('../research/generated/darkness-wide.json', import.meta.url), 'utf8'));
		const learnt = Object.values(summary.townPenaltyFromCleanAir as Record<string, number>).map((v) => -v);
		RULES.townPenalty.slice(0, 4).forEach((value, i) => expect(Math.abs(value - learnt[i]!)).toBeLessThan(0.06));
		expect(summary.cleanAirPlaces).toBeGreaterThan(20_000);
		const india = summary.indiaOutOfSample;
		expect(india.withHazeAndTownPenalty.typicalMiss).toBeLessThan(india.today.typicalMiss / 2);
	});
});

describe('the plan’s words', () => {
	test('say which haze the night was worked out with', () => {
		expect(sentences.darknessTonight([0.4, 0.5], true, 'forecast', december)).toBe('On this night, with the Moon and the haze forecast, between 40% and 50% of them, on average.');
		expect(sentences.darknessTonight([0.4, 0.5], false, 'typical', december)).toContain('with the haze usual in December');
	});
});
