import { describe, expect, test } from 'vitest';
import { destinations } from '#content/destinations/index.ts';
import { horizonToward, type HorizonAt, type RegionHorizon } from '#lib/regions/horizon.ts';
import bengaluruHorizon from '#content/regions/bengaluru/horizon.json' with { type: 'json' };
import provenance from '#content/regions/bengaluru/provenance.json' with { type: 'json' };

const horizon = bengaluruHorizon as unknown as RegionHorizon & { layers: Record<string, string> };

/** An invented profile: each direction's value is its own number of degrees, divided by 10. */
const invented: HorizonAt = { groundM: 0, degrees: Array.from({ length: 360 }, (_, d) => d / 10), highest: { degrees: 35.9, toward: 359, km: 1 }, lookedKm: 50 };

describe("Bengaluru's horizons", () => {
	test('carry the notice and disclaimer the Copernicus licence asks for, word for word', () => {
		expect(horizon.notice).toBe(
			'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved'
		);
		expect(horizon.disclaimer).toBe(
			'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30'
		);
	});

	test('name the elevation data they were made from, as provenance records it', () => {
		expect(horizon.layers.elevation).toBe(provenance.layers.elevation.version);
		expect(provenance.layers.elevation.url).toBe('https://registry.opendata.aws/copernicus-dem/');
	});

	test('are held only for destinations Cosmos knows, never for leads', () => {
		const known = new Set(destinations.map(({ id }) => id));
		for (const [id, at] of Object.entries(horizon.destinations)) {
			expect(known.has(id), id).toBe(true);
			expect(at.degrees).toHaveLength(360);
		}
	});
});

describe('reading a profile', () => {
	test('gives the whole degree a direction falls in', () => {
		expect(horizonToward(invented, 90)).toBe(9);
		expect(horizonToward(invented, 90.4)).toBe(9);
		expect(horizonToward(invented, 90.5)).toBe(9.1); // each value covers half a degree either side
	});

	test('wraps round past north', () => {
		expect(horizonToward(invented, 359.6)).toBe(0);
		expect(horizonToward(invented, -0.4)).toBe(0);
		expect(horizonToward(invented, -1)).toBe(35.9);
		expect(horizonToward(invented, 720 + 45)).toBe(4.5);
	});

	test('refuses a profile that does not go all the way round', () => {
		expect(() => horizonToward({ ...invented, degrees: invented.degrees.slice(0, 180) }, 10)).toThrow(/360/);
	});
});
