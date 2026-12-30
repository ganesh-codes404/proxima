import { describe, expect, test } from 'vitest';
import real from './fixtures/open-meteo-outlook.json' with { type: 'json' };
import { blendOdds, dayOfYear, FORECAST_SKILL, forecastClearPct, inTen, LAST_ENSEMBLE_TRUST, runsClear, trust, typicalClearPct, TRUST_BY_DAY, type ClearOddsFile } from '#lib/weather/odds.ts';
import { nightsFrom, OUTLOOK_DAYS, OUTLOOK_STOPS_AT, outlookCell, outlooksFor, readRuns, SOURCES, windowTimes, type OutlookStore, type SavedRuns } from '../worker/outlook.ts';

const HOUR = 3600;
// 30 December 2026, 1 pm in India.
const NOW = Date.parse('2026-12-30T07:30:00Z');
const START = Date.parse('2026-12-30T00:00:00Z') / 1000;
const cell = { lat: 13.4, lon: 77.7 };

/** An answer like Open-Meteo's: a control and members, every `step` hours from START. */
function answer(days: number, step: number, cloud: (run: number, time: number) => number | null, runs = 51) {
	const time = Array.from({ length: (days * 24) / step }, (_, i) => START + i * step * HOUR);
	const hourly: Record<string, (number | null)[]> = { time };
	for (let r = 0; r < runs; r++) hourly[r === 0 ? 'cloud_cover' : `cloud_cover_member${String(r).padStart(2, '0')}`] = time.map((t) => cloud(r, t));
	return { latitude: cell.lat, longitude: cell.lon, hourly };
}

/** A climatology where every square is clear 40% of evenings and 50% of the hours before dawn, all year. */
const flat: ClearOddsFile = { data: { '13,77': [Array(24).fill(40), Array(24).fill(50)] } };

describe('the usual odds through the year', () => {
	test('reads between the 24 points by a straight line and wraps at the year end', () => {
		const file: ClearOddsFile = { data: { '13,77': [Array.from({ length: 24 }, (_, i) => i * 4), Array(24).fill(0)] } };
		// Point i sits at day (i + 0.5) × 365 / 24: point 0 at about day 7.6, point 1 at about 22.8.
		// 8 January is day 7, just before point 0, so it reads between the last point (92) and the first (0).
		expect(typicalClearPct(file, cell, '2026-01-08', 'evening')).toBeCloseTo(92 * (0.5 - (7 * 24) / 365), 6);
		expect(typicalClearPct(file, cell, '2026-01-16', 'evening')).toBeCloseTo(2, 0);
		// On 1 January, between the last point (92) and the first (0).
		const newYear = typicalClearPct(file, cell, '2026-01-01', 'evening')!;
		expect(newYear).toBeGreaterThan(0);
		expect(newYear).toBeLessThan(92);
		expect(typicalClearPct(file, { lat: 30, lon: 70 }, '2026-01-01', 'evening')).toBeNull();
	});
	test('31 December of a leap year counts as the year’s last day', () => {
		expect(dayOfYear('2028-12-31')).toBe(364);
		expect(dayOfYear('2026-01-01')).toBe(0);
	});
	test('the real file covers both regions’ cities', async () => {
		const file = (await import('#content/clear-odds.json')).default as unknown as ClearOddsFile;
		for (const at of [{ lat: 12.97, lon: 77.59 }, { lat: 17.38, lon: 78.46 }]) {
			const january = typicalClearPct(file, at, '2027-01-15', 'evening')!;
			const july = typicalClearPct(file, at, '2027-07-15', 'evening')!;
			expect(january).toBeGreaterThan(july); // the monsoon
		}
	});
});

describe('how much a forecast counts', () => {
	test('less and less the further ahead, and the long-range models barely move the usual odds', () => {
		const days = Array.from({ length: 16 }, (_, d) => trust(d, 'ensemble'));
		for (let d = 1; d < days.length; d++) expect(days[d]).toBeLessThanOrEqual(days[d - 1]!);
		expect(trust(0, 'ensemble')).toBe(TRUST_BY_DAY[0]);
		expect(trust(20, 'extended')).toBeLessThanOrEqual(0.2);
		expect(trust(40, 'extended')).toBeLessThanOrEqual(0.05);
		expect(trust(80, 'seasonal')).toBe(0);
	});
	test('blending moves the usual share towards the runs', () => {
		expect(blendOdds(100, 40, 0, 'ensemble')).toBeCloseTo(40 + TRUST_BY_DAY[0]! * 60);
		expect(blendOdds(null, 40, 0, 'ensemble')).toBe(40);
		expect(blendOdds(80, null, 0, 'ensemble')).toBe(80);
	});
	test('a share of runs is never certain, and needs enough runs', () => {
		expect(runsClear(Array.from({ length: 51 }, () => [0, 0]))!.pct).toBeCloseTo((100 * 51.5) / 52);
		expect(runsClear(Array.from({ length: 51 }, () => [100, 100]))!.pct).toBeCloseTo((100 * 0.5) / 52);
		expect(runsClear([[0], [0], [0], [0]])).toBeNull();
		expect(runsClear([[0], [0], [0], [0], [0], [null]])!.runs).toBe(5);
	});
	test('the weights for the first week follow how fast the forecasts lost skill in 2025', () => {
		expect(TRUST_BY_DAY).toHaveLength(8);
		expect(TRUST_BY_DAY[0]).toBe(0.9);
		for (let d = 1; d < 8; d++) expect(TRUST_BY_DAY[d]! / 0.9).toBeCloseTo(FORECAST_SKILL.skill[d]! / FORECAST_SKILL.skill[0]!, 1);
		expect(trust(15, 'ensemble')).toBe(LAST_ENSEMBLE_TRUST);
	});
	test('the forecast odds come from the check of 2025, not from the cloud number alone', () => {
		expect(FORECAST_SKILL.calibration).toHaveLength(8);
		for (const [, b] of FORECAST_SKILL.calibration) expect(b).toBeLessThan(0);
		// More cloud forecast, lower odds; a clearer time of year, higher odds.
		expect(forecastClearPct(10, 60, 1)).toBeGreaterThan(forecastClearPct(50, 60, 1));
		expect(forecastClearPct(50, 60, 1)).toBeGreaterThan(forecastClearPct(90, 60, 1));
		expect(forecastClearPct(30, 80, 2)).toBeGreaterThan(forecastClearPct(30, 20, 2));
		// A clear forecast counts for less a week out than tonight.
		expect(forecastClearPct(5, 50, 7)).toBeLessThan(forecastClearPct(5, 50, 0));
		// Past a week, day 7's numbers; never certain either way.
		expect(forecastClearPct(5, 50, 12)).toBe(forecastClearPct(5, 50, 7));
		for (const cloud of [0, 100]) for (const usual of [0, 100, null]) {
			const pct = forecastClearPct(cloud, usual, 0);
			expect(pct).toBeGreaterThanOrEqual(1);
			expect(pct).toBeLessThanOrEqual(99);
		}
		const [a, b, c] = FORECAST_SKILL.calibration[3]!;
		expect(forecastClearPct(40, 70, 3)).toBeCloseTo(100 / (1 + Math.exp(-(a! + b! * 0.4 + c! * Math.log(0.7 / 0.3)))), 6);
	});
	test('plain words never say never or always', () => {
		expect([0, 4, 55, 96, 100].map(inTen)).toEqual(['1 in 10', '1 in 10', '6 in 10', '9 in 10', '9 in 10']);
	});
});

describe('reading the ensembles', () => {
	test('a real ECMWF ensemble answer: every run, only the night hours', () => {
		const runs = readRuns(real.ensemble)!;
		expect(runs.runs).toHaveLength(51);
		expect(runs.times.every((t) => [0, 15, 16, 17, 18, 21, 22, 23].includes(new Date(t * 1000).getUTCHours()))).toBe(true);
		expect(runs.times).toHaveLength(3 * 8);
	});
	test('a real EC46 answer, every six hours', () => {
		const runs = readRuns(real.extended)!;
		expect(runs.runs).toHaveLength(51);
		expect(runs.times.map((t) => new Date(t * 1000).getUTCHours())).toEqual([0, 18, 0, 18, 0, 18, 0, 18, 0, 18]);
	});
	test.each([null, {}, { hourly: { time: [1] } }, { hourly: { time: [1, 2], cloud_cover: [1] } }])('refuses a malformed answer', (bad) => {
		expect(readRuns(bad)).toBeNull();
	});
	test('night windows by universal time', () => {
		const day = Date.parse('2027-01-10T00:00:00Z') / 1000;
		expect(windowTimes('2027-01-10', 'evening', false)).toEqual([15, 16, 17, 18].map((h) => day + h * HOUR));
		expect(windowTimes('2027-01-10', 'beforeDawn', false)).toEqual([21, 22, 23].map((h) => day + h * HOUR));
		expect(windowTimes('2027-01-10', 'evening', true)).toEqual([day + 18 * HOUR]);
		expect(windowTimes('2027-01-10', 'beforeDawn', true)).toEqual([day + 18 * HOUR, day + 24 * HOUR]);
	});
});

describe('the odds for each night', () => {
	const allClear = () => 0;
	const found = {
		ensemble: readRuns(answer(15, 1, allClear))!,
		extended: readRuns(answer(46, 6, () => 100))!,
		seasonal: readRuns(answer(OUTLOOK_DAYS, 6, allClear))!
	};
	const nights = nightsFrom(found, cell, NOW, flat);

	test('every night to three months ahead, from tonight', () => {
		expect(nights).toHaveLength(OUTLOOK_DAYS);
		expect(nights[0]).toMatchObject({ date: '2026-12-30', daysAhead: 0 });
		expect(nights.at(-1)!.daysAhead).toBe(OUTLOOK_DAYS - 1);
	});
	test('the 15-day ensemble first, then EC46, then SEAS5', () => {
		expect(nights[0]!.evening).toMatchObject({ basis: 'ensemble', typicalPct: 40, runs: 51 });
		expect(nights[0]!.evening!.clearPct).toBe(Math.round(40 + TRUST_BY_DAY[0]! * (100 * 51.5 / 52 - 40)));
		expect(nights[20]!.evening).toMatchObject({ basis: 'extended' });
		expect(nights[20]!.evening!.clearPct).toBeLessThan(40); // EC46 says cloudy, so a little below the usual
		expect(nights[20]!.evening!.clearPct).toBeGreaterThan(30); // but only a little, that far ahead
		expect(nights[60]!.evening).toMatchObject({ basis: 'seasonal' });
		expect(nights[80]!.evening).toMatchObject({ basis: 'seasonal', clearPct: 40 }); // SEAS5 counts for nothing past 60 days
	});
	test('the hours before dawn on their own', () => {
		expect(nights[0]!.beforeDawn).toMatchObject({ basis: 'ensemble', typicalPct: 50 });
	});
	test('with no forecast at all, the usual odds alone', () => {
		const none = nightsFrom({}, cell, NOW, flat);
		expect(none[5]!.evening).toEqual({ clearPct: 40, typicalPct: 40, runsPct: null, runs: 0, basis: 'typical' });
		expect(nightsFrom({}, { lat: 30, lon: 70 }, NOW, flat)[0]!.evening).toBeNull();
	});
	test('before 6 am in India, tonight is still last night', () => {
		expect(nightsFrom({}, cell, Date.parse('2026-12-30T22:00:00Z'), flat)[0]!.date).toBe('2026-12-30');
		expect(nightsFrom({}, cell, Date.parse('2026-12-31T01:00:00Z'), flat)[0]!.date).toBe('2026-12-31');
	});
});

describe('the outlook service', () => {
	function setup(status: Record<string, number> = {}) {
		const saved = new Map<string, SavedRuns>();
		const calls = new Map<string, number>();
		const asked: string[] = [];
		const store: OutlookStore = {
			readRuns: (key) => saved.get(key) ?? null,
			writeRuns: (key, value) => void saved.set(key, value),
			callsOn: (day) => calls.get(day) ?? 0,
			addCalls: (day, n) => void calls.set(day, (calls.get(day) ?? 0) + n)
		};
		const fetch = async (url: string) => {
			asked.push(url);
			const kind = url.includes('ensemble-api') ? 'ensemble' : url.includes('ec46') ? 'extended' : 'seasonal';
			const body = kind === 'ensemble' ? answer(15, 1, () => 10) : answer(kind === 'extended' ? 46 : OUTLOOK_DAYS, 6, () => 10);
			return Response.json(body, { status: status[kind] ?? 200 });
		};
		return { saved, calls, asked, ask: (now = NOW, cells = [cell]) => outlooksFor(cells, { store, fetch, now }) };
	}

	test('asks each source once for a half-degree square and counts the calls', async () => {
		const { asked, calls, ask } = setup();
		const outlook = (await ask()).get('13.4,77.7')!;
		expect(outlook.ok && outlook.cell).toEqual({ lat: 13.5, lon: 77.5 });
		expect(asked).toHaveLength(3);
		expect(calls.get('2026-12-30')).toBe(SOURCES.reduce((sum, s) => sum + s.calls, 0));
		expect(outlook.ok && Object.keys(outlook.forecasts).sort()).toEqual(['ensemble', 'extended', 'seasonal']);
	});
	test('nearby points share a square, and fresh runs are reused', async () => {
		const { asked, ask } = setup();
		await ask(NOW, [cell, { lat: 13.6, lon: 77.4 }]);
		expect(asked).toHaveLength(3);
		await ask(NOW + 3_600_000);
		expect(asked).toHaveLength(3);
		await ask(NOW + 13 * 3_600_000); // the 15-day ensemble is stale after 12 hours; the others are not
		expect(asked).toHaveLength(4);
	});
	test('a source that fails is left out, and the others still stand', async () => {
		const { ask } = setup({ extended: 503 });
		const outlook = (await ask()).get('13.4,77.7')!;
		expect(outlook.ok && Object.keys(outlook.forecasts).sort()).toEqual(['ensemble', 'seasonal']);
	});
	test('stops before the hourly forecast’s share of the day', async () => {
		const { calls, asked, ask } = setup();
		calls.set('2026-12-30', OUTLOOK_STOPS_AT - 5);
		const outlook = (await ask()).get('13.4,77.7')!;
		expect(asked).toHaveLength(0);
		expect(outlook).toEqual({ ok: false, reason: 'limit-reached' });
	});
	test('outlook squares are half a degree', () => {
		expect(outlookCell({ lat: 12.9, lon: 77.6 })).toEqual({ lat: 13, lon: 77.5 });
		expect(outlookCell({ lat: 17.4, lon: 78.2 })).toEqual({ lat: 17.5, lon: 78 });
	});
});
