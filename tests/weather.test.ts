import { describe, expect, test } from 'vitest';
import saved from './fixtures/open-meteo.json' with { type: 'json' };
import { createWeatherProvider } from '#lib/weather/client.ts';
import { roundPoint } from '#lib/core/location.ts';
import { cellFrom, combine, DAILY_CALLS, forecastFor, FRESH_FOR, USABLE_FOR, type Forecast, type Store } from '../worker/forecast.ts';

const NOW = Date.parse('2026-12-19T13:00:00Z');
const cell = { lat: 17.4, lon: 78.5 };

function setup({ weather = 200, air = 200 } = {}) {
	const cells = new Map<string, Forecast>();
	const calls = new Map<string, number>();
	const asked: string[] = [];
	const store: Store = {
		read: (key) => cells.get(key) ?? null,
		write: (key, value) => void cells.set(key, value),
		callsOn: (day) => calls.get(day) ?? 0,
		addCalls: (day, n) => void calls.set(day, (calls.get(day) ?? 0) + n)
	};
	const status = { weather, air };
	const fetch = async (url: string) => {
		asked.push(url);
		const isAir = url.includes('air-quality');
		return Response.json(isAir ? saved.air : saved.weather, { status: isAir ? status.air : status.weather });
	};
	return { store, calls, asked, status, ask: (now = NOW) => forecastFor(cell, { store, fetch, now }) };
}

describe('which points the service accepts', () => {
	const ask = (query: string) => cellFrom(new URLSearchParams(query));
	test('rounded points in India', () => {
		expect(ask('lat=17.4&lon=78.5')).toEqual(cell);
		expect(ask('lat=13&lon=77.6')).toEqual({ lat: 13, lon: 77.6 });
	});
	test.each(['', 'lat=17.4', 'lat=17.385&lon=78.456', 'lat=51.5&lon=0.1', 'lat=abc&lon=78.5', 'lat=1e1&lon=78.5', 'lat=-17.4&lon=78.5', 'lat= 17.4&lon=78.5'])(
		'refuses "%s"',
		(query) => expect(ask(query)).toBeNull()
	);
});

describe('reading a real Open-Meteo answer', () => {
	test('keeps every hour and matches haze by time', () => {
		const hours = combine(saved.weather, saved.air);
		expect(hours).toHaveLength(216);
		expect(hours[0]).toEqual({
			time: new Date(saved.weather.hourly.time[0]! * 1000).toISOString(),
			cloudPct: saved.weather.hourly.cloud_cover[0],
			rainChancePct: saved.weather.hourly.precipitation_probability[0],
			haze: saved.air.hourly.aerosol_optical_depth[0],
			pm25: saved.air.hourly.pm2_5[0]
		});
		expect(hours.at(-1)!.haze).toBeNull();
	});
	test('leaves out hours with gaps instead of guessing', () => {
		const gap = structuredClone(saved.weather) as { hourly: Record<string, (number | null)[]> };
		gap.hourly.cloud_cover![3] = null;
		expect(combine(gap, null)).toHaveLength(215);
	});
	test.each([null, {}, { hourly: {} }, { hourly: { time: [1], cloud_cover: [1, 2], precipitation_probability: [1] } }])(
		'refuses a malformed answer',
		(answer) => expect(() => combine(answer, null)).toThrow()
	);
});

describe('fetching, saving and limits', () => {
	test('asks once, then reuses the forecast for three hours', async () => {
		const s = setup();
		const first = await s.ask();
		expect(await s.ask(NOW + FRESH_FOR - 1)).toEqual(first);
		expect(s.asked).toHaveLength(2);
		await s.ask(NOW + FRESH_FOR);
		expect(s.asked).toHaveLength(4);
	});
	test('only rounded coordinates leave the service', async () => {
		const s = setup();
		await s.ask();
		for (const url of s.asked) expect(url).toContain('latitude=17.4&longitude=78.5&');
	});
	test('shows an older forecast with its true age when Open-Meteo is down', async () => {
		const s = setup();
		await s.ask();
		s.status.weather = 500;
		expect(await s.ask(NOW + 6 * 3_600_000)).toMatchObject({ ok: true, asOf: new Date(NOW).toISOString() });
		expect(await s.ask(NOW + USABLE_FOR)).toEqual({ ok: false, reason: 'unavailable' });
	});
	test('still gives cloud when only the haze service is down', async () => {
		const answer = await setup({ air: 500 }).ask();
		expect(answer).toMatchObject({ ok: true });
		if (answer.ok) expect(answer.hours.every((hour) => hour.haze === null)).toBe(true);
	});
	test('stops before the free limit', async () => {
		const s = setup();
		s.calls.set('2026-12-19', DAILY_CALLS - 1);
		expect(await s.ask()).toEqual({ ok: false, reason: 'limit-reached' });
		expect(s.asked).toHaveLength(0);
		expect(await s.ask(NOW + 12 * 3_600_000)).toMatchObject({ ok: true }); // a new UTC day
	});
	test('failed requests count towards the limit', async () => {
		const s = setup({ weather: 500 });
		expect(await s.ask()).toEqual({ ok: false, reason: 'unavailable' });
		expect(s.calls.get('2026-12-19')).toBe(2);
	});
});

describe('the page side', () => {
	const at = roundPoint({ lat: 17.38405, lon: 78.45636 });
	const provider = (respond: () => Promise<Response>) => createWeatherProvider(respond as typeof fetch).forecast(at);
	const hours = [{ time: '2026-12-19T13:00:00Z', cloudPct: 5, rainChancePct: 0, haze: null, pm25: null }];

	test('credits Open-Meteo and keeps the forecast time', async () => {
		const result = await provider(async () => Response.json({ ok: true, asOf: '2026-12-19T13:00:00Z', hours }));
		expect(result).toMatchObject({ ok: true, data: hours, provenance: { source: 'Open-Meteo', asOf: '2026-12-19T13:00:00Z' } });
	});
	test.each([
		['a dropped connection', async () => Promise.reject(new TypeError('failed')), 'unavailable'],
		['a web page instead of data', async () => new Response('<html>'), 'unavailable'],
		['an empty forecast', async () => Response.json({ ok: true, asOf: '2026-12-19T13:00:00Z', hours: [] }), 'unavailable'],
		['the daily limit', async () => Response.json({ ok: false, reason: 'limit-reached' }, { status: 503 }), 'limit-reached']
	])('turns %s into a reason', async (_, respond, reason) => {
		expect(await provider(respond)).toEqual({ ok: false, reason });
	});
});
