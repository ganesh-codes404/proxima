import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import clearOdds from '#content/clear-odds.json' with { type: 'json' };
import type { HourWeather } from '#lib/core/contracts.ts';
import { comfortsKey, campWords, loadComforts } from '#lib/places/comforts.ts';
import { loadCatalogue } from '#lib/places/catalogue.ts';
import { bestWindow, chanceFor, chanceWords, forecastChance, outlookChance, typicalChance, type Chance } from '#lib/tonight/chances.ts';
import { createOutlookProvider } from '#lib/weather/client.ts';
import { typicalClearPct, type ClearOddsFile } from '#lib/weather/odds.ts';

const file = clearOdds as unknown as ClearOddsFile;
const hyderabad = { lat: 17.38, lon: 78.46 };
const hour = (iso: string, cloudPct: number, cloudSpreadPct?: number): HourWeather =>
	({ time: iso, cloudPct, rainPct: 0, haze: null, pm25: null, ...(cloudSpreadPct === undefined ? {} : { cloudSpreadPct }) }) as unknown as HourWeather;
/** The evening window of 1 February 2027: 8:30 pm to 12:30 am in India, 15:00 to 18:00 universal time. */
const evening = (cloud: number, spread?: number) => [15, 16, 17, 18].map((h) => hour(`2027-02-01T${h}:00:00Z`, cloud, spread));

describe('the chance of a clear sky', () => {
	test('from the forecast: a clear forecast is likelier clear than a cloudy one, and never certain', () => {
		const clear = forecastChance(evening(5), file, hyderabad, '2027-02-01', '2027-02-01', 'evening')!;
		const cloudy = forecastChance(evening(90), file, hyderabad, '2027-02-01', '2027-02-01', 'evening')!;
		expect(clear.basis).toBe('forecast');
		expect(clear.pct).toBeGreaterThan(cloudy.pct);
		expect(clear.pct).toBeLessThan(100);
		expect(cloudy.pct).toBeGreaterThan(0);
	});

	test('needs every hour of the window, and goes no further than a week before the outlook takes over', () => {
		expect(forecastChance(evening(5).slice(1), file, hyderabad, '2027-02-01', '2027-02-01', 'evening')).toBeNull();
		const far = chanceFor({ hours: evening(5), outlook: null, file, at: hyderabad, date: '2027-02-01', today: '2027-01-20', window: 'evening' })!;
		expect(far.basis).toBe('typical'); // twelve days ahead: no forecast is used, only how often the date is clear
		expect(far.pct).toBe(Math.round(typicalClearPct(file, hyderabad, '2027-02-01', 'evening')!));
	});

	test('takes the outlook when there is one, and says what it rests on', () => {
		const night = { date: '2027-02-10', daysAhead: 9, evening: { clearPct: 62, typicalPct: 70, runsPct: 40, runs: 51, basis: 'ensemble' as const }, beforeDawn: null };
		const chance = chanceFor({ hours: [], outlook: [night], file, at: hyderabad, date: '2027-02-10', today: '2027-02-01', window: 'evening' })!;
		expect(chance).toMatchObject({ pct: 62, basis: 'ensemble', typicalPct: 70 });
		expect(outlookChance(night, 'beforeDawn')).toBeNull();
	});

	test('in words: odds out of ten, the hours, and its basis, never a promise', () => {
		const make = (basis: Chance['basis'], pct = 78, spread: number | null = null): Chance => ({ pct, window: 'evening', basis, typicalPct: 60, daysAhead: 1, spread });
		expect(chanceWords(make('forecast')).odds).toBe('8 in 10');
		expect(chanceWords(make('forecast')).label).toBe('chance of a clear evening');
		expect(chanceWords(make('forecast')).note).toMatch(/four weather models/);
		expect(chanceWords(make('forecast')).note).toMatch(/it was right \d times in 10/);
		expect(chanceWords(make('forecast', 78, 55)).note).toMatch(/models disagree/);
		expect(chanceWords(make('ensemble')).note).toMatch(/51 runs/);
		expect(chanceWords(make('seasonal')).note).toMatch(/no forecast knows one night’s cloud/);
		expect(chanceWords(make('typical')).note).toMatch(/Not a forecast/);
		for (const basis of ['forecast', 'ensemble', 'extended', 'seasonal', 'typical'] as const) {
			const { odds, label, note } = chanceWords(make(basis, 99));
			expect(`${odds} ${label} ${note}`, basis).not.toMatch(/will be clear|guarantee|certain|10 in 10/i);
		}
	});

	test('chooses the evening unless the hours before dawn are much likelier clear', () => {
		const e = typicalChance(file, hyderabad, '2027-02-01', '2027-02-01', 'evening')!;
		const d = { ...e, window: 'beforeDawn' as const };
		expect(bestWindow(e, { ...d, pct: e.pct + 10 })).toBe(e);
		expect(bestWindow({ ...e, pct: 30 }, { ...d, pct: 60 })!.window).toBe('beforeDawn');
		expect(bestWindow(null, d)).toBe(d);
	});
});

describe('the outlook from the weather service', () => {
	test('asks Cosmos itself with the rounded square, and turns every failure into a reason', async () => {
		const asked: string[] = [];
		const ok = createOutlookProvider(async (url) => (asked.push(String(url)), Response.json({ ok: true, asOf: 'x', cell: { lat: 17.5, lon: 78.5 }, forecasts: {}, nights: [] })));
		expect((await ok.outlook({ lat: 17.4, lon: 78.5 })).ok).toBe(true);
		expect(asked).toEqual(['/api/outlook?lat=17.4&lon=78.5']);
		const limited = createOutlookProvider(async () => Response.json({ ok: false, reason: 'limit-reached' }));
		expect(await limited.outlook({ lat: 17.4, lon: 78.5 })).toEqual({ ok: false, reason: 'limit-reached' });
		const broken = createOutlookProvider(async () => {
			throw new Error('down');
		});
		expect((await broken.outlook({ lat: 17.4, lon: 78.5 })).ok).toBe(false);
	});
});

describe('places to eat and stay, and the ground for a tent', () => {
	test('every place Explore shows has its entry, found by the same key', async () => {
		const [catalogue, comforts] = await Promise.all([loadCatalogue(), loadComforts()]);
		const missing = catalogue.filter((place) => !comforts.places[comfortsKey(place)]).map(({ id }) => id);
		expect(missing).toEqual([]);
		expect(comforts.notChecked).toMatch(/^Nobody has checked these/);
	});

	test('the page says nobody has checked them before naming any, and never says camping is allowed', () => {
		const page = readFileSync(new URL('../src/routes/place/+page.svelte', import.meta.url), 'utf8');
		const section = page.slice(page.indexOf('<section aria-labelledby="comforts-heading"'));
		expect(section.indexOf('{comforts.notChecked}')).toBeGreaterThan(-1);
		expect(section.indexOf('{comforts.notChecked}')).toBeLessThan(section.indexOf('here.food'));
		expect(section).toContain('never whether camping is allowed');
		for (const score of [0, 2, 5, 9]) expect(campWords(score)).toMatch(/ground for a tent$/);
	});
});
