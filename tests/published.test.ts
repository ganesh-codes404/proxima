import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { destinations } from '#content/destinations/index.ts';
import { regions } from '#content/regions.ts';
import { stillNeeded, type DataFound } from '#lib/destinations/readiness.ts';
import { byPlace, expected, expectedSeen, quantile, spread, unfit, visits, type Observation } from '#lib/planner/observed.ts';
import { PLAN_RULES } from '#lib/planner/rules.ts';
import published from '../pipeline/regions/published.json' with { type: 'json' };
import { invented } from './fixtures/invented-world.ts';

// Phase 9: the way from a checked place to a planned one, and the comparison of the darkness model with what
// people saw. Nothing here is published yet, so the region checks pass trivially today and guard the first one.

const read = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const today = new Date('2026-12-28T12:00:00+05:30');

describe('published destinations reach the pipeline, and nothing else does', () => {
	test("the pipeline's list matches the published records", () => {
		const expectedPlaces = Object.fromEntries(
			destinations
				.filter(({ status }) => status === 'published')
				.toSorted((a, b) => (a.id < b.id ? -1 : 1))
				.map(({ id, regionId, name, at }) => [id, { region: regionId, name, lat: at.lat, lon: at.lon }])
		);
		expect(published.places, 'Run npm run published-places').toEqual(expectedPlaces);
	});

	for (const region of regions.filter(({ origins }) => origins.length)) {
		const folder = `src/content/regions/${region.id}`;
		const darkness = read(`${folder}/darkness.json`).destinations as Record<string, unknown>;
		const horizon = read(`${folder}/horizon.json`).destinations as Record<string, unknown>;
		const travel = readdirSync(new URL(`../${folder}/travel/`, import.meta.url)).map(
			(file) => read(`${folder}/travel/${file}`).destinations as Record<string, Record<string, Record<string, unknown>>>
		);
		const ours = destinations.filter((d) => d.regionId === region.id && d.status === 'published').map(({ id }) => id);

		test(`${region.name}: the region's data covers published destinations only, so no draft's position is in the app`, () => {
			const inTrips = new Set(travel.flatMap((trips) => Object.values(trips).flatMap((to) => Object.keys(to))));
			for (const id of [...Object.keys(darkness), ...Object.keys(horizon), ...inTrips]) expect(ours, id).toContain(id);
		});

		test(`${region.name}: every published destination has darkness, a horizon and a trip from every starting point`, () => {
			const pipeline = `Run the pipeline's destinations step for ${region.id}`;
			for (const id of ours) {
				expect(darkness[id], `${id}: ${pipeline}`).toBeDefined();
				expect(horizon[id], `${id}: ${pipeline}`).toBeDefined();
				const from = travel.flatMap((trips) => Object.entries(trips).filter(([, to]) => to[id] && Object.keys(to[id]!).length));
				expect(from.length, `${id}: ${pipeline}`).toBe(region.origins.length);
			}
		});
	}
});

describe('what a destination still needs', () => {
	const data: DataFound = { weather: true, pipeline: true, region: { darkness: true, horizon: true, originsWithTrips: 104, origins: 104 } };

	test('a fully checked, listed and planned destination needs nothing', () => {
		expect(stillNeeded(invented('ready'), today, data)).toEqual([]);
	});

	test('a draft is asked what publishing would ask: access, the re-check date, a second review and an open sky', () => {
		const draft = { ...invented('draft'), status: 'draft' as const, nightAccess: { value: null }, openSky: { value: null }, secondReview: undefined };
		const left = stillNeeded(draft as never, today, data);
		expect(left).toContain('nightAccess: not confirmed');
		expect(left).toContain('secondReview: nobody else has read the evidence');
		expect(left.some((item) => item.startsWith('openSky: not confirmed'))).toBe(true);
	});

	test('a published destination is reminded of each list and of the pipeline', () => {
		const left = stillNeeded(invented('new'), today, { weather: false, pipeline: false, region: { darkness: false, horizon: true, originsWithTrips: 3, origins: 104 } });
		expect(left).toEqual([
			'weather: not listed yet. Run npm run weather-points',
			'pipeline: not listed yet. Run npm run published-places',
			expect.stringMatching(/^darkness: none worked out yet\. Run the pipeline's destinations step: cd pipeline && uv run python -m cosmos_pipeline invented-region destinations$/),
			expect.stringMatching(/^trips: only 3 of 104 starting neighbourhoods have a trip here\./)
		]);
	});

	test('a region without starting neighbourhoods expects no planner data', () => {
		expect(stillNeeded(invented('elsewhere'), today, { weather: true, pipeline: true, region: null })).toEqual([]);
	});
});

describe('the darkness model against what people saw', () => {
	const at = (altitude: number) => ({ altitude });

	test('only dark, moonless observations are compared', () => {
		expect(unfit(at(-12), at(-30))).toBe('twilight');
		expect(unfit(at(-25), at(10))).toBe('moon-up');
		expect(unfit(at(-25), at(-1))).toBeNull();
	});

	test('a natural sky: a meter reads 22.0, and the faintest star is about 6.2', () => {
		const natural = expected(0);
		expect(natural.meter).toBeCloseTo(PLAN_RULES.darkness.naturalSkyMagnitude, 6);
		expect(natural.chart).toBeCloseTo(6.24, 2);
		expect(natural.band).toBe(1);
	});

	test('past the brightest sky the eyesight model covers, there is no faintest star to compare', () => {
		expect(expected(10).chart).toBeNull();
		expect(expected(10).meter).toBeLessThan(18.9);
	});

	const observation = (change: Partial<Observation>): Observation => ({ lat: 13.1, lon: 77.6, ut: '2024-03-10T16:30Z', chart: null, meter: null, atlas: 0.05, ...change });

	test('observations count by place, so a place observed hundreds of times counts once', () => {
		const places = byPlace([
			...Array.from({ length: 300 }, () => observation({ chart: 4 })),
			observation({ lat: 12.5, lon: 78.0, chart: 6, meter: 21.0, atlas: 0.5 }),
			observation({ lat: 12.5, lon: 78.0, chart: 5, ut: '2014-01-01T16:30Z', atlas: 0.5 })
		]);
		expect(places).toHaveLength(2);
		const busy = places.find((p) => p.observations === 300)!;
		expect(busy.chart).toMatchObject({ observed: 4, count: 300 });
		expect(busy.chart!.difference).toBeCloseTo(4 - expected(0.05).chart!, 6);
		const other = places.find((p) => p.observations === 2)!;
		expect(other.chart!.observed).toBe(5.5);
		expect(other.meter!.difference).toBeCloseTo(21.0 - expected(0.5).meter, 6);
		expect(other.years).toEqual([2014, 2024]);
	});

	test('the spread is the middle place and the middle half', () => {
		expect(quantile([1, 2, 3, 4, 5], 0.25)).toBe(2);
		expect(spread([3, -1, 1, 5, 2])).toEqual({ places: 5, middle: 2, low: 1, high: 3 });
		expect(spread([])).toBeNull();
	});

	test("a visitor's Milky Way is set against the atlas level: plain at 1 and 2, faint at 3, lost from 4", () => {
		expect([1, 2, 3, 4, 5].map(expectedSeen)).toEqual(['milky-way-clear', 'milky-way-clear', 'milky-way-faint', 'milky-way-not-seen', 'milky-way-not-seen']);
		const seen = (value: 'milky-way-clear' | 'milky-way-faint' | 'milky-way-not-seen', method: 'visited' | 'phoned' = 'visited') => ({ value, method, checkedOn: '2026-12-20' });
		const found = visits(
			[
				invented('dark', { skySeen: seen('milky-way-clear') }),
				invented('glow', { skySeen: seen('milky-way-faint') }),
				invented('told', { skySeen: seen('milky-way-clear', 'phoned') as never }),
				invented('unvisited')
			],
			(id) => ({ dark: 0.01, glow: 0.05, told: 0.01, unvisited: 0.01 })[id] ?? null
		);
		expect(found.map(({ id, verdict }) => [id, verdict])).toEqual([
			['dark', 'agrees'],
			['glow', 'brighter']
		]);
	});
});
