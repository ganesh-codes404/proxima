import { describe, expect, test } from 'vitest';
import type { BodyName, GeoPoint } from '#lib/core/contracts.ts';
import { night, position, tonight } from '#lib/sky/engine.ts';
import jpl from './fixtures/jpl.json' with { type: 'json' };

const places = new Map<string, GeoPoint>(jpl.places.map(({ name, lat, lon }) => [name, { lat, lon }]));
const placeNamed = (name: string) => places.get(name)!;
const rad = Math.PI / 180;

/** The real angle between two directions in the sky. */
function separation(a: { altitude: number; azimuth: number }, b: typeof a) {
	const cos =
		Math.sin(a.altitude * rad) * Math.sin(b.altitude * rad) +
		Math.cos(a.altitude * rad) * Math.cos(b.altitude * rad) * Math.cos((a.azimuth - b.azimuth) * rad);
	return Math.acos(Math.min(1, cos)) / rad;
}

describe('positions match NASA JPL', () => {
	test('the reference covers every body, place and time', () => {
		expect(jpl.positions).toHaveLength(7 * 3 * 6);
	});

	test.each(jpl.positions)('$body from $place at $time', (expected) => {
		const actual = position(expected.body as BodyName, placeNamed(expected.place), new Date(expected.time));
		expect(separation(actual, expected)).toBeLessThan(0.01);
		if (expected.body !== 'Sun') expect(Math.abs(actual.lit * 100 - expected.litPct)).toBeLessThan(1);
	});
});

describe('night times match NASA JPL', () => {
	/** JPL's altitude at any moment, read between its 10-minute steps. */
	function jplAltitude(body: string, place: string, date: string, time: Date) {
		const track = jpl.tracks.find((t) => t.body === body && t.place === place && t.night === date)!;
		const steps = (time.getTime() - Date.parse(track.start)) / (track.stepMinutes * 60_000);
		const i = Math.floor(steps);
		const [before, after] = [track.altitudes[i]!, track.altitudes[i + 1]!];
		return before + (after - before) * (steps - i);
	}

	/** How often JPL has the body cross the horizon, upwards (1) or downwards (-1). */
	function jplCrossings(body: string, place: string, date: string, direction: 1 | -1) {
		const { altitudes } = jpl.tracks.find((t) => t.body === body && t.place === place && t.night === date)!;
		return altitudes.filter((altitude, i) => {
			const next = altitudes[i + 1];
			if (next === undefined || Math.sign(next - altitude) !== direction) return false;
			return altitude > -0.83 !== next > -0.83;
		}).length;
	}

	const nights = jpl.tracks
		.filter((t) => t.body === 'Sun')
		.map((t) => ({ place: t.place, date: t.night }));

	test.each(nights)('$place on $date', ({ place, date }) => {
		const result = night(placeNamed(place), date);
		const sunAt = (time: Date | null) => jplAltitude('Sun', place, date, time!);
		const moonAt = (time: Date | null) => jplAltitude('Moon', place, date, time!);

		// At sunset the Sun's centre is 0.83 degrees down: its top edge, plus bending by the air.
		for (const time of [result.sunset, result.sunrise]) expect(Math.abs(sunAt(time) + 0.83)).toBeLessThan(0.1);
		for (const time of [result.darkFrom, result.darkUntil]) expect(Math.abs(sunAt(time) + 18)).toBeLessThan(0.1);
		// The Moon rises about 50 minutes later each day, so some nights have no rise or no set.
		for (const [time, direction] of [[result.moonrise, 1], [result.moonset, -1]] as const) {
			if (time) expect(Math.abs(moonAt(time) + 0.83)).toBeLessThan(0.1);
			else expect(jplCrossings('Moon', place, date, direction)).toBe(0);
		}

		const order = [result.sunset, result.darkFrom, result.darkUntil, result.sunrise].map(Number);
		expect(order).toEqual(order.toSorted((a, b) => a - b));
	});
});

describe('every night of a year', () => {
	test.each([...places])('%s always has a sunset, darkness and a sunrise', (_, at) => {
		const day = Date.parse('2027-01-01T00:00:00Z');
		for (let i = 0; i < 365; i += 5) {
			const result = night(at, new Date(day + i * 86_400_000).toISOString().slice(0, 10));
			expect(result.sunset && result.darkFrom && result.darkUntil && result.sunrise).toBeTruthy();
		}
	});
});

describe('tonight', () => {
	const hyderabad = placeNamed('Hyderabad');
	test.each([
		['2 am means the night still going on', '2026-12-20T02:00', '2026-12-19'],
		['9 am means the coming evening', '2026-12-20T09:00', '2026-12-20'],
		['3 pm means the coming evening', '2026-12-20T15:00', '2026-12-20'],
		['9 pm means now', '2026-12-20T21:00', '2026-12-20']
	])('%s', (_, time, date) => {
		expect(tonight(hyderabad, new Date(`${time}+05:30`)).date).toBe(date);
	});
});
