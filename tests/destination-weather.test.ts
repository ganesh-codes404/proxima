import { describe, expect, test } from 'vitest';
import { destinations } from '#content/destinations/index.ts';
import weatherPoints from '#content/weather-points.json' with { type: 'json' };
import type { HourWeather, WeatherPoints } from '#lib/core/contracts.ts';
import { roundPoint } from '#lib/core/location.ts';
import { plan } from '#lib/planner/plan.ts';
import { createDestinationWeatherProvider } from '#lib/weather/client.ts';
import type { RegionAreas } from '#lib/regions/areas.ts';
import { regionForecasts, weatherIdsFor } from '#lib/weather/destinations.ts';
import { createPhoneDestinationWeather } from '#lib/weather/on-phone.ts';
import { weatherPointsFor } from '#lib/weather/points.ts';
import { invented, noon, request, world } from './fixtures/invented-world.ts';
import single from './fixtures/open-meteo.json' with { type: 'json' };
import many from './fixtures/open-meteo-many.json' with { type: 'json' };
import {
	CALLS_PER_PLACE,
	combine,
	DAILY_CALLS,
	destinationForecasts,
	eachPlace,
	forecastsFor,
	FRESH_FOR,
	idsFrom,
	keyOf,
	MOST_PER_REQUEST,
	MOST_PLACES,
	USABLE_FOR,
	type Cell,
	type Forecast,
	type Store
} from '../worker/forecast.ts';

// Weather for destinations (docs/ROADMAP.md, Phase 7): many squares in one request, the call count, stale answers,
// limits, and never the person's position. Every place here is invented.

const NOW = Date.parse('2027-01-07T06:30:00Z');
const HOUR = 3_600_000;
const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Invented squares in open country, 0.1 degree apart. */
const squares = (count: number): Cell[] => Array.from({ length: count }, (_, i) => ({ lat: 12 + Math.floor(i / 10) / 10, lon: 77 + (i % 10) / 10 }));
const latitudes = (url: string) => new URL(url).searchParams.get('latitude')!.split(',');
const longitudes = (url: string) => new URL(url).searchParams.get('longitude')!.split(',');

/** Open-Meteo as a test double: a list for several places, in order, marked as Open-Meteo marks them. */
function openMeteo() {
	const asked: string[] = [];
	const status = { weather: 200, air: 200 };
	const fetch = async (url: string) => {
		asked.push(url);
		const isAir = url.includes('air-quality');
		const one = isAir ? single.air : single.weather;
		const places = latitudes(url);
		const body = places.length === 1 ? one : places.map((lat, i) => ({ ...one, latitude: Number(lat), ...(i ? { location_id: i } : {}) }));
		return Response.json(body, { status: isAir ? status.air : status.weather });
	};
	return { asked, status, fetch };
}

function memoryStore() {
	const cells = new Map<string, Forecast>();
	const calls = new Map<string, number>();
	const store: Store = {
		read: (key) => cells.get(key) ?? null,
		write: (key, value) => void cells.set(key, value),
		callsOn: (date) => calls.get(date) ?? 0,
		addCalls: (date, n) => void calls.set(date, (calls.get(date) ?? 0) + n)
	};
	return { store, cells, calls };
}

function setup() {
	const service = openMeteo();
	const memory = memoryStore();
	return { ...service, ...memory, ask: (cells: Cell[], now = NOW) => forecastsFor(cells, { store: memory.store, fetch: service.fetch, now }) };
}

describe('reading an answer for several places', () => {
	test('a real Open-Meteo answer for two places is read in the order asked', () => {
		const weather = eachPlace(many.weather, 2);
		const air = eachPlace(many.air, 2);
		const hours = weather.map((w, i) => combine(w, air[i]));
		expect(hours.map((h) => h.length)).toEqual([216, 216]);
		const second = many.weather[1]!;
		expect(hours[1]![0]!.cloudPct).toBe(second.hourly.cloud_cover[0]);
		expect(hours[1]![0]!.haze).toBe(many.air[1]!.hourly.aerosol_optical_depth[0]);
	});
	test('one place comes back as a single answer, as before', () => {
		expect(eachPlace(single.weather, 1)).toEqual([single.weather]);
	});
	test.each<[string, unknown]>([
		['the wrong number of places', many.weather.slice(0, 1)],
		['places out of order', many.weather.toReversed()],
		['something that is not a list', { hourly: {} }]
	])('refuses %s', (_, answer) => {
		expect(() => eachPlace(answer, 2)).toThrow();
	});
});

describe('splitting long lists', () => {
	test(`asks for at most ${MOST_PER_REQUEST} squares at a time, and answers every square`, async () => {
		const s = setup();
		const cells = squares(120);
		const answers = await s.ask(cells);
		expect(s.asked).toHaveLength(6); // three requests, each for weather and for haze
		expect(s.asked.filter((url) => !url.includes('air-quality')).map((url) => latitudes(url).length)).toEqual([50, 50, 20]);
		expect(cells.every((cell) => answers.get(keyOf(cell))?.ok)).toBe(true);
	});
	test('each square is asked for once, however often it is listed', async () => {
		const s = setup();
		await s.ask([...squares(3), ...squares(3)]);
		expect(s.asked.map((url) => latitudes(url).length)).toEqual([3, 3]);
	});
	test('the service accepts at most 100 destinations, by id only', () => {
		const ask = (ids: string) => idsFrom(new URLSearchParams({ ids }));
		expect(ask('a-camp,b-camp,a-camp')).toEqual(['a-camp', 'b-camp']);
		expect(ask(Array.from({ length: MOST_PLACES }, (_, i) => `place-${i}`).join(','))).toHaveLength(MOST_PLACES);
		for (const bad of ['', Array.from({ length: MOST_PLACES + 1 }, (_, i) => `place-${i}`).join(','), 'A-Camp', 'camp,,other', '12.97,77.59', 'camp;drop']) {
			expect(ask(bad)).toBeNull();
		}
	});
	test('the website and the service agree on the longest list', async () => {
		const asked: string[] = [];
		const ids = Array.from({ length: MOST_PLACES + 1 }, (_, i) => `invented-${i}`);
		await createDestinationWeatherProvider((async (url: string) => (asked.push(url), Response.json({ ok: false }))) as typeof fetch).forecasts(ids);
		expect(asked.map((url) => idsFrom(new URL(url, 'https://cosmos.invalid').searchParams)?.length)).toEqual([MOST_PLACES, 1]);
	});
	test('the website splits a long list into requests the service accepts', async () => {
		const asked: string[] = [];
		const provider = createDestinationWeatherProvider((async (url: string) => {
			asked.push(url);
			const ids = new URL(url, 'https://cosmos.invalid').searchParams.get('ids')!.split(',');
			return Response.json({ ok: true, forecasts: Object.fromEntries(ids.map((id) => [id, { ok: true, asOf: new Date(NOW).toISOString(), hours: [hour] }])) });
		}) as typeof fetch);
		const ids = Array.from({ length: 150 }, (_, i) => `invented-${i}`);
		const results = await provider.forecasts(ids);
		expect(asked.map((url) => url.split('ids=')[1]!.split(',').length)).toEqual([100, 50]);
		expect(Object.keys(results)).toEqual(ids);
		expect(Object.values(results).every(({ ok }) => ok)).toBe(true);
	});
});

const hour: HourWeather = { time: '2027-01-07T14:00:00.000Z', cloudPct: 5, rainChancePct: 0, haze: 0.2, pm25: 20 };

describe('the call count', () => {
	test(`counts ${CALLS_PER_PLACE} calls for every square asked for, however they are grouped`, async () => {
		const s = setup();
		await s.ask(squares(120));
		expect(s.calls.get(day(NOW))).toBe(240);
	});
	test('saved forecasts cost nothing for three hours, then only the stale squares are asked for', async () => {
		const s = setup();
		await s.ask(squares(10));
		await s.ask(squares(10), NOW + FRESH_FOR - 1);
		expect(s.calls.get(day(NOW))).toBe(20);
		await s.ask(squares(12), NOW + FRESH_FOR - 1);
		expect(s.asked.at(-1)!).toContain('latitude=12.1,12.1&');
		expect(s.calls.get(day(NOW))).toBe(24);
	});
	test('failed requests count too', async () => {
		const s = setup();
		s.status.weather = 500;
		await s.ask(squares(5));
		expect(s.calls.get(day(NOW))).toBe(10);
	});
});

describe('stale answers', () => {
	test('an older forecast is shown with its true age while Open-Meteo is down, then dropped after 12 hours', async () => {
		const s = setup();
		await s.ask(squares(2));
		s.status.weather = 500;
		const later = await s.ask(squares(2), NOW + 6 * HOUR);
		expect([...later.values()]).toEqual([expect.objectContaining({ ok: true, asOf: new Date(NOW).toISOString() }), expect.objectContaining({ ok: true })]);
		const tooOld = await s.ask(squares(2), NOW + USABLE_FOR);
		expect([...tooOld.values()]).toEqual([{ ok: false, reason: 'unavailable' }, { ok: false, reason: 'unavailable' }]);
	});
	test('in one request, a square with an older forecast keeps it, and one without says so', async () => {
		const s = setup();
		await s.ask(squares(1));
		s.status.weather = 500;
		const answers = await s.ask(squares(2), NOW + 4 * HOUR);
		expect(answers.get(keyOf(squares(1)[0]!))).toMatchObject({ ok: true, asOf: new Date(NOW).toISOString() });
		expect(answers.get(keyOf(squares(2)[1]!))).toEqual({ ok: false, reason: 'unavailable' });
	});
	test('a broken answer for one place fails only that place', async () => {
		const memory = memoryStore();
		const fetch = async (url: string) => {
			const one = url.includes('air-quality') ? single.air : single.weather;
			const body = latitudes(url).map((_, i) => (i === 1 ? { location_id: 1, hourly: {} } : { ...one, ...(i ? { location_id: i } : {}) }));
			return Response.json(body);
		};
		const answers = await forecastsFor(squares(3), { store: memory.store, fetch, now: NOW });
		expect([...answers.values()].map(({ ok }) => ok)).toEqual([true, false, true]);
	});
	test('haze can fail on its own, and the cloud forecast still stands', async () => {
		const s = setup();
		s.status.air = 500;
		const answers = await s.ask(squares(3));
		for (const answer of answers.values()) expect(answer.ok && answer.hours.every(({ haze }) => haze === null)).toBe(true);
	});
});

describe('limits', () => {
	test('stops at the daily limit: squares it can afford are asked for, the rest say so', async () => {
		const s = setup();
		s.calls.set(day(NOW), DAILY_CALLS - 30 * CALLS_PER_PLACE);
		const answers = await s.ask(squares(80));
		expect(s.asked.filter((url) => !url.includes('air-quality')).map((url) => latitudes(url).length)).toEqual([30]);
		expect(s.calls.get(day(NOW))).toBe(DAILY_CALLS);
		const reasons = [...answers.values()].map((answer) => (answer.ok ? 'ok' : answer.reason));
		expect(reasons.filter((reason) => reason === 'ok')).toHaveLength(30);
		expect(reasons.filter((reason) => reason === 'limit-reached')).toHaveLength(50);
	});
	test('at the limit nothing is asked, older forecasts are still shown, and a new day starts again', async () => {
		const s = setup();
		await s.ask(squares(1));
		s.calls.set(day(NOW), DAILY_CALLS);
		const answers = await s.ask(squares(2), NOW + 4 * HOUR);
		expect(s.asked).toHaveLength(2);
		expect([...answers.values()].map((answer) => (answer.ok ? 'ok' : answer.reason))).toEqual(['ok', 'limit-reached']);
		const tomorrow = Date.parse('2027-01-08T00:30:00Z');
		expect([...(await s.ask(squares(2), tomorrow)).values()].every(({ ok }) => ok)).toBe(true);
	});
});

describe("never the person's position", () => {
	const points: WeatherPoints = {
		'invented-north-camp': { region: 'invented-region', lat: 13.4, lon: 77.7 },
		'invented-south-camp': { region: 'invented-region', lat: 12.2, lon: 77.1 },
		'invented-other-camp': { region: 'elsewhere', lat: 17.4, lon: 78.5 }
	};
	const squareOf = (url: string) => latitudes(url).map((lat, i) => `${lat},${longitudes(url)[i]}`);

	test('the weather service looks up only published destinations, by their own squares', async () => {
		const s = setup();
		const answers = await destinationForecasts(['invented-north-camp', 'nowhere', 'constructor'], points, (cells) => s.ask(cells));
		expect(answers.nowhere).toEqual({ ok: false, reason: 'unknown-place' });
		expect(answers.constructor).toEqual({ ok: false, reason: 'unknown-place' });
		expect(answers['invented-north-camp']).toMatchObject({ ok: true });
		expect(s.asked.flatMap(squareOf)).toEqual(['13.4,77.7', '13.4,77.7']);
	});

	test('the website sends destination ids and nothing else', async () => {
		const asked: string[] = [];
		await createDestinationWeatherProvider((async (url: string) => {
			asked.push(url);
			return Response.json({ ok: false, reason: 'unavailable' });
		}) as typeof fetch).forecasts(weatherIdsFor('invented-region', points));
		expect(asked).toEqual(['/api/destination-weather?ids=invented-north-camp,invented-south-camp']);
	});

	test('the phone app asks Open-Meteo only for the destinations’ own squares', async () => {
		const service = openMeteo();
		const kept = new Map<string, string>();
		const storage = {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem(key: string, value: string) {
				Object.assign(storage, { [key]: value });
				kept.set(key, value);
			},
			removeItem: (key: string) => void kept.delete(key)
		};
		const provider = createPhoneDestinationWeather(storage as unknown as Storage, service.fetch, points, () => NOW);
		const results = await provider.forecasts(weatherIdsFor('invented-region', points));
		expect(Object.values(results).every(({ ok }) => ok)).toBe(true);
		const allowed = new Set(Object.values(points).map(({ lat, lon }) => `${lat},${lon}`));
		for (const url of service.asked) for (const square of squareOf(url)) expect(allowed.has(square)).toBe(true);
		expect(JSON.parse(kept.get('weather calls')!).total).toBe(4);
	});

	test('a plan always asks for every published destination in its region, so the list does not depend on where the person starts', async () => {
		const asked: string[][] = [];
		const provider = { forecasts: async (ids: string[]) => (asked.push(ids), {}) };
		await regionForecasts('invented-region', provider, points);
		expect(asked).toEqual([['invented-north-camp', 'invented-south-camp']]);
		expect(regionForecasts.length).toBe(3); // the region, the provider and the list: no starting point
	});
});

describe('forecasts reach the planner', () => {
	test('answers become the planner’s forecasts, and failures are kept with their reasons', async () => {
		const date = '2027-01-07';
		const places = [invented('north-forecast-test-camp'), invented('south-forecast-test-camp')];
		const points: WeatherPoints = Object.fromEntries(places.map(({ id, at }) => [id, { region: 'invented-region', ...roundPoint(at) }]));
		const base = world(places, [date], noon(date));
		const hours = base.forecasts[places[0]!.id]!.hours;
		const provider = {
			forecasts: async () => ({
				[places[0]!.id]: { ok: true as const, data: hours, provenance: { kind: 'forecast' as const, source: 'Open-Meteo', url: 'https://open-meteo.com/', asOf: noon(date).toISOString() } },
				[places[1]!.id]: { ok: false as const, reason: 'limit-reached' as const }
			})
		};
		const { forecasts, missing } = await regionForecasts('invented-region', provider, points);
		expect(missing).toEqual({ [places[1]!.id]: 'limit-reached' });
		expect(forecasts[places[0]!.id]!.fetchedAt).toEqual(noon(date));

		const result = plan(request(date), { ...base, forecasts });
		if (!result.ok) throw new Error(result.problems.join(' '));
		const known = result.recommendations.find((r) => r.destinationId === places[0]!.id)!;
		const unknown = result.recommendations.find((r) => r.destinationId === places[1]!.id)!;
		expect(known.factors.find(({ name }) => name === 'weather')!.known).toBe('forecast');
		expect(unknown.factors.find(({ name }) => name === 'weather')!.known).toBe('unknown');
	});
});

const areaFiles = Object.fromEntries(
	Object.entries(import.meta.glob<RegionAreas>('/src/content/regions/*/areas.json', { import: 'default', eager: true })).map(([path, file]) => [
		path.split('/')[4]!,
		file
	])
);

describe('the list of weather squares', () => {
	test('lists exactly the published destinations, then the dark areas, each at its own 10 km square, and is up to date', () => {
		expect(weatherPoints.points, 'Run npm run weather-points').toEqual(weatherPointsFor(destinations, areaFiles));
		const ids = Object.keys(weatherPoints.points);
		const published = destinations.filter(({ status }) => status === 'published');
		expect(ids.slice(0, published.length).toSorted()).toEqual(published.map(({ id }) => id).toSorted());
		const areas = ids.slice(published.length);
		expect(areas.length).toBeGreaterThan(50);
		for (const id of areas) expect(id).toMatch(/^area-\d{3,4}-\d{3,5}$/);
		for (const [regionId, file] of Object.entries(areaFiles)) {
			for (const [id, { at }] of Object.entries(file.areas)) expect(weatherPoints.points[id as never]).toEqual({ region: regionId, ...roundPoint(at) });
		}
	});
	test('a region asks for at most one group of squares, so one request covers them all', () => {
		for (const regionId of Object.keys(areaFiles)) expect(weatherIdsFor(regionId).length).toBeLessThanOrEqual(100);
	});
	test('no area shares an id with a destination', () => {
		const areas = Object.values(areaFiles).flatMap((file) => Object.keys(file.areas));
		for (const { id } of destinations) expect(areas).not.toContain(id);
	});
	test('names no unpublished destination', () => {
		const unpublished = destinations.filter(({ status }) => status !== 'published').map(({ id }) => id);
		expect(unpublished.length).toBeGreaterThan(0);
		for (const id of unpublished) expect(Object.keys(weatherPoints.points)).not.toContain(id);
	});
});
