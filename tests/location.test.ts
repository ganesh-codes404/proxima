import { describe, expect, expectTypeOf, test } from 'vitest';
import type { GeoPoint, WeatherProvider } from '#lib/core/contracts.ts';
import { roundPoint } from '#lib/core/location.ts';

describe('location rounding', () => {
	test('keeps no more than one decimal place, anywhere in India', () => {
		for (let lat = 6; lat < 38; lat += 0.317) {
			for (let lon = 68; lon < 98; lon += 0.413) {
				const rounded = roundPoint({ lat, lon });
				expect(String(rounded.lat)).toMatch(/^\d+(\.\d)?$/);
				expect(String(rounded.lon)).toMatch(/^\d+(\.\d)?$/);
				expect(Math.abs(rounded.lat - lat)).toBeLessThanOrEqual(0.0501);
				expect(Math.abs(rounded.lon - lon)).toBeLessThanOrEqual(0.0501);
			}
		}
	});

	test('nearby homes become the same point', () => {
		expect(roundPoint({ lat: 17.3851, lon: 78.4867 })).toEqual(
			roundPoint({ lat: 17.4102, lon: 78.4561 })
		);
	});

	test('drops any extra fields, such as accuracy', () => {
		const fromPhone = { lat: 17.385, lon: 78.486, accuracy: 4 };
		expect(Object.keys(roundPoint(fromPhone))).toEqual(['lat', 'lon']);
	});

	test.each([
		{ lat: NaN, lon: 78 },
		{ lat: 91, lon: 78 },
		{ lat: 17, lon: 181 }
	])('rejects %j', (bad) => {
		expect(() => roundPoint(bad)).toThrow(RangeError);
	});

	test('the weather provider does not accept a precise location', () => {
		expectTypeOf<GeoPoint>().not.toExtend<Parameters<WeatherProvider['forecast']>[0]>();
	});
});
