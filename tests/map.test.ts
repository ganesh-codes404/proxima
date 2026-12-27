import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { glowBand, glowShade } from '#lib/map/glow.ts';
import { openFreeMap } from '#lib/map/openfreemap.ts';
import { regions } from '#content/regions.ts';
import { boxContains, boxInside, INDIA_ONLY, inRegion, REGION } from '#lib/map/region.ts';
import { mapStyle } from '#lib/map/style.ts';

const style = mapStyle(openFreeMap, 'https://example.test/glow.png');

describe("India's border is never drawn wrongly", () => {
	test('no layer draws a border or names a country or state', () => {
		const layers = style.layers.map((layer) => ('source-layer' in layer ? layer['source-layer'] : layer.type));
		expect([...new Set(layers)].toSorted()).toEqual(['background', 'place', 'raster', 'transportation', 'water']);
		const named = style.layers.filter((layer) => layer.type === 'symbol').map((layer) => JSON.stringify(layer.filter));
		expect(named).toHaveLength(3);
		for (const filter of named) expect(filter).toMatch(/\["literal",\["(city|town|village)"\]\]/);
	});

	// Points just inside the nearest neighbours: Sri Lanka, Pakistan, Nepal and Bangladesh.
	const neighbours = [[9.8, 80.2], [24.4, 71], [26.4, 87], [21.7, 88.9]] as const;

	test('the map stops far short of every neighbour', () => {
		for (const [lat, lon] of neighbours) expect(inRegion({ lat, lon })).toBe(false);
		expect(REGION).toEqual({ west: 75.5, south: 15, east: 81.5, north: 20.5 });
	});

	test('no area declared wholly Indian reaches a neighbour', () => {
		for (const area of INDIA_ONLY) for (const [lat, lon] of neighbours) expect(boxContains(area, { lat, lon })).toBe(false);
	});

	test("every region's map fits inside an area that is wholly Indian", () => {
		for (const { id, mapBox } of regions) {
			if (mapBox) expect(INDIA_ONLY.some((area) => boxInside(mapBox, area)), id).toBe(true);
		}
	});
});

describe('sky glow', () => {
	test('uses the published levels', () => {
		expect([0, 0.014, 0.0594, 0.087, 0.11, 0.688, 2.18, 3, 7.1].map(glowBand)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5]);
	});

	test('gets steadily lighter, and stays within range', () => {
		const shades = [0, 0.05, 0.1, 0.5, 2, 10, 40, 400].map(glowShade);
		expect(shades).toEqual(shades.toSorted((a, b) => a - b));
		expect([shades[0], shades.at(-1)]).toEqual([0, 1]);
		expect(glowShade(Number.NaN)).toBe(0);
	});

	test('the picture matches the shape of the map region, so pins and glow line up', () => {
		const picture = readFileSync(new URL('../src/content/sky-glow.png', import.meta.url));
		const [width, height] = [picture.readUInt32BE(16), picture.readUInt32BE(20)];
		const stretch = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
		const wanted = (stretch(REGION.north) - stretch(REGION.south)) / (((REGION.east - REGION.west) * Math.PI) / 180);
		expect(height / width).toBeCloseTo(wanted, 2);
	});
});
