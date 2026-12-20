import { describe, expect, test } from 'vitest';
import { position } from '#lib/sky/engine.ts';
import { globe, pointUnder, TOWARDS_US, type GlobeName } from '#lib/sky/globe.ts';
import { skyTurn, starPlacer } from '#lib/sky/stars.ts';

const hyderabad = { lat: 17.3753, lon: 78.4744 };

// JPL Horizons, 20 December 2026: the point on each world facing Hyderabad, the point under the Sun,
// and how long the light takes in minutes. JPL counts longitude westwards for the planets, and gives
// latitude measured from a flattened surface, so both are converted below.
const jpl = [
	['Moon', '2026-12-20T17:00Z', 353.066421, -6.667971, 40.142226, -1.269816, 0.02017331],
	['Moon', '2027-06-11T20:30Z', 4.981393, 5.101896, 90.546159, 1.230723, 0.02107979],
	['Mars', '2026-12-20T17:00Z', 239.796171, 23.071722, 275.110964, 15.514364, 8.37220455],
	['Mars', '2027-06-11T20:30Z', 149.98136, 25.429599, 107.97678, 22.901255, 11.80735953],
	['Jupiter', '2026-12-20T17:00Z', 54.45663, -0.51358, 63.461341, -0.0189, 39.4770634],
	['Jupiter', '2027-06-11T20:30Z', 303.849938, -0.358539, 294.338656, -0.853736, 48.1936228],
	['Saturn', '2026-12-20T17:00Z', 188.098364, -7.569462, 182.765534, -10.821505, 76.53825044],
	['Saturn', '2027-06-11T20:30Z', 154.853294, -16.511294, 159.609897, -13.861368, 82.28291728]
] as const;
const flattening: Record<string, number> = { Moon: 0, Mars: 0.00589, Jupiter: 0.06487, Saturn: 0.09796 };
const rad = Math.PI / 180;
const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('worlds are turned the way NASA JPL says', () => {
	test.each(jpl)('%s at %s', (body, time, lon, lat, sunLon, sunLat, lightMinutes) => {
		const seen = globe(body, hyderabad, new Date(time));
		const east = (value: number) => (body === 'Moon' ? value : 360 - value);
		const fromCentre = (value: number) => Math.atan(Math.tan(value * rad) * (1 - flattening[body]!) ** 2) / rad;
		for (const [direction, expectedLon, expectedLat] of [[TOWARDS_US, lon, lat], [seen.sun, sunLon, sunLat]] as const) {
			const point = pointUnder(seen, direction);
			expect(apart(point.lon, east(expectedLon))).toBeLessThan(0.3);
			expect(Math.abs(point.lat - fromCentre(expectedLat))).toBeLessThan(0.1);
		}
		expect(Math.abs(seen.lightSeconds / 60 / lightMinutes - 1)).toBeLessThan(0.0002); // within a second of an hour and a half
	});
});

test('the side facing us is as lit as the sky engine says', () => {
	for (const body of ['Moon', 'Venus', 'Mars', 'Mercury'] as GlobeName[]) {
		const time = new Date('2026-12-20T17:00Z');
		const seen = globe(body, hyderabad, time);
		expect((1 + seen.sun[2]) / 2).toBeCloseTo(position(body, hyderabad, time).lit, 2);
		expect(Math.hypot(...seen.sun)).toBeCloseTo(1, 6);
	}
});

test('the turned sky puts stars where the star placer does', () => {
	const time = new Date('2026-12-20T17:00Z');
	const turn = skyTurn(hyderabad, time);
	const place = starPlacer(hyderabad, time);
	for (const [ra, dec] of [[101.2872, -16.7161], [279.2347, 38.7837], [0, 89]] as const) {
		const star = [Math.cos(dec * rad) * Math.cos(ra * rad), Math.cos(dec * rad) * Math.sin(ra * rad), Math.sin(dec * rad)];
		const [north, west, up] = [0, 3, 6].map((row) => star.reduce((sum, value, i) => sum + value * turn[row + i]!, 0)) as [number, number, number];
		const { altitude, azimuth } = place(ra, dec);
		expect(Math.asin(up) / rad).toBeCloseTo(altitude, 6);
		expect(apart(Math.atan2(-west, north) / rad, azimuth)).toBeLessThan(1e-6);
	}
});
