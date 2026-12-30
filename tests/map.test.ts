import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import { overlaySource, type RegionDarkness } from '#lib/map/darkness.ts';
import { GLOW_YEAR, glowBand, glowShade } from '#lib/map/glow.ts';
import { openFreeMap } from '#lib/map/openfreemap.ts';
import { regions } from '#content/regions.ts';
import { destinations } from '#content/destinations/index.ts';
import bengaluruDarkness from '#content/regions/bengaluru/darkness.json' with { type: 'json' };
import { boxContains, boxInside, INDIA_ONLY, inRegion, REGION } from '#lib/map/region.ts';
import { glowPicture, mapStyle } from '#lib/map/style.ts';
import GlowCaption from '#lib/ui/GlowCaption.svelte';

const darkness = bengaluruDarkness as RegionDarkness;
const style = mapStyle(openFreeMap, glowPicture('https://example.test/glow.png', REGION));
const tiled = mapStyle(openFreeMap, overlaySource(darkness, 'bengaluru-darkness'));

describe("India's border is never drawn wrongly", () => {
	test.each([
		['the Places map', style],
		["a region's tiled overlay", tiled]
	])('no layer of %s draws a border or names a country or state', (_, { layers: all }) => {
		const layers = all.map((layer) => ('source-layer' in layer ? layer['source-layer'] : layer.type));
		expect([...new Set(layers)].toSorted()).toEqual(['background', 'place', 'raster', 'transportation', 'water']);
		const named = all.filter((layer) => layer.type === 'symbol').map((layer) => JSON.stringify(layer.filter));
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

describe('darkness overlay', () => {
	const bengaluru = regions.find(({ id }) => id === 'bengaluru')!;

	test("covers the region's own map box, which is wholly Indian", () => {
		expect(darkness.overlay.bounds).toEqual(bengaluru.mapBox);
		expect(tiled.sources.glow).toMatchObject({ type: 'raster', bounds: [75.3, 10.8, 80.1, 15.3], minzoom: 4, maxzoom: 8 });
	});

	test('is the same year as the levels the app uses', () => {
		expect(darkness.dataYear).toBe(GLOW_YEAR);
		expect(darkness.overlay.dataYear).toBe(GLOW_YEAR);
	});

	test('the caption shows the data year and says a dark area is not by itself a place to stop', () => {
		const { body } = render(GlowCaption, { props: { dataYear: darkness.overlay.dataYear } });
		expect(darkness.overlay.dataYear).toBe(2025);
		expect(body).toContain('Town light in the night sky in 2025');
		expect(body).toContain('grew from 2014 to 2025');
		expect(body).toContain('the sky may be brighter still');
		expect(body).toContain('A dark area is not by itself a place to stop');
	});

	test('holds darkness only for destinations Cosmos knows, never for leads', () => {
		const known = new Set(destinations.map(({ id }) => id));
		for (const id of Object.keys(darkness.destinations)) expect(known.has(id), id).toBe(true);
	});

	test('says why the change since 2014 is missing, rather than leaving it blank', () => {
		if (!darkness.change.worked) expect(darkness.change.note).toMatch(/Earthdata/);
		for (const place of Object.values(darkness.destinations)) if (!darkness.change.worked) expect(place.change).toBeNull();
	});

	test('once worked out, says which years it compared and gives every destination a change', () => {
		if (!darkness.change.worked) return;
		const { fromYear, toYear } = darkness.change;
		expect([fromYear, toYear]).toEqual([2014, 2025]);
		expect(darkness.change.note).toContain(`from ${fromYear} to ${toYear}`);
		expect(darkness.change.note).toMatch(/^Counted in every value/);
		for (const place of Object.values(darkness.destinations)) {
			expect(place.change).not.toBeNull();
			expect(place.change).toMatchObject({ fromYear, toYear });
		}
	});
});
