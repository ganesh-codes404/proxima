import { describe, expect, test } from 'vitest';
import { cities } from '#content/cities.ts';
import { DEFAULT_ZONES, regions } from '#content/regions.ts';
import type { Origin, Region } from '#lib/core/contracts.ts';
import { REGION } from '#lib/map/region.ts';
import { homeRegion, regionById, regionProblems } from '#lib/regions/regions.ts';

type Made = { mapBox: unknown; origins: unknown[]; data: { layer: string }[] };
type Provenance = { layers: Record<string, Record<string, string>> };
/** What the pipeline wrote for each region, found by folder, so a region it has not run for is noticed. */
const made = import.meta.glob<Made>('../src/content/regions/*/region.json', { import: 'default', eager: true });
const provenances = import.meta.glob<Provenance>('../src/content/regions/*/provenance.json', { import: 'default', eager: true });
const madeFor = (id: string) => made[`../src/content/regions/${id}/region.json`]!;

const today = new Date('2026-12-27T12:00:00Z');

/** An invented region, used only in these tests. Its point and box are real places in southern India. */
const example: Region = {
	id: 'test-region',
	name: 'Test Region',
	state: 'Karnataka',
	reference: { lat: 12.97, lon: 77.59 },
	timezone: 'Asia/Kolkata',
	mapBox: { west: 75, south: 11, east: 80, north: 15 },
	zones: DEFAULT_ZONES,
	modes: ['car'],
	origins: [],
	data: []
};
const origin = (id: string, lat: number, lon: number): Origin => ({ id, name: `Invented ${id}`, at: { lat, lon }, osm: 'node/1', group: 'g1' });
const altered = (change: Partial<Region>): Region => ({ ...example, ...change });

describe('the real regions', () => {
	test('pass every rule', () => {
		for (const region of regions) expect(regionProblems(region, new Date()), region.id).toEqual([]);
		expect(new Set(regions.map(({ id }) => id)).size).toBe(regions.length);
	});

	test("every region's map area, starting points and data come from the pipeline, and its point from the city", () => {
		expect(Object.keys(made).map((path) => path.split('/').at(-2)).toSorted()).toEqual(regions.map(({ id }) => id).toSorted());
		for (const region of regions) {
			expect(region.reference).toEqual(cities.find(({ id }) => id === region.id)!.at);
			expect([region.mapBox, region.origins, region.data]).toEqual([madeFor(region.id).mapBox, madeFor(region.id).origins, madeFor(region.id).data]);
			expect(region.origins.length, region.id).toBeGreaterThan(50);
			expect(region.data.map(({ layer }) => layer)).toEqual(['roads', 'routing', 'speed-limits', 'settlement']);
		}
	});

	test("every region's data versions repeat its provenance file exactly", () => {
		for (const region of regions) {
			const { layers } = provenances[`../src/content/regions/${region.id}/provenance.json`]!;
			for (const { layer, ...version } of region.data) {
				const recorded = layers[layer]!;
				expect(version, `${region.id} ${layer}`).toEqual({ source: recorded.source, url: recorded.url, version: recorded.version, retrieved: recorded.retrieved, licence: recorded.licence, checksum: recorded.checksum });
			}
		}
	});

	test("the place list's map keeps the area its glow picture was drawn for", () => {
		expect(REGION).toEqual({ west: 75.5, south: 15, east: 81.5, north: 20.5 });
	});

	test('every region uses its city name and point, so there is one source for them', () => {
		for (const region of regions) {
			const city = cities.find(({ id }) => id === region.id)!;
			expect([region.name, region.state, region.reference]).toEqual([city.name, city.state, city.at]);
		}
	});

	test('an unknown region is an error, not a guess', () => {
		expect(() => regionById('atlantis')).toThrow();
	});
});

describe('a region is refused when', () => {
	test.each<[string, Partial<Region>, string]>([
		['its map crosses into Sri Lanka', { mapBox: { west: 76, south: 9, east: 81, north: 14 } }, 'mapBox: reaches outside the areas known to be wholly Indian'],
		['its map reaches the Bangladesh border', { mapBox: { west: 85, south: 19, east: 89, north: 22 }, reference: { lat: 20.3, lon: 85.8 } }, 'mapBox: reaches outside the areas known to be wholly Indian'],
		['its map edges are the wrong way round', { mapBox: { west: 80, south: 11, east: 75, north: 15 } }, 'mapBox: its edges are the wrong way round'],
		['its map leaves out the city', { mapBox: { west: 75, south: 14, east: 80, north: 15 } }, 'mapBox: does not contain the city'],
		['a band of travel time leaves a gap', { zones: [{ id: 'quick', fromMinutes: 0, toMinutes: 45 }, { id: 'outing', fromMinutes: 60, toMinutes: null }] }, 'zones: bands must start at 0 and follow on, and only the last may have no end'],
		['the last band has an end', { zones: [{ id: 'quick', fromMinutes: 0, toMinutes: 45 }] }, 'zones: bands must start at 0 and follow on, and only the last may have no end'],
		['it has no bands', { zones: [] }, 'zones: bands must start at 0 and follow on, and only the last may have no end'],
		['two starting points are closer than 3 km', { origins: [origin('a', 12.97, 77.59), origin('b', 12.98, 77.6)] }, 'origins: a and b are closer than 3 km'],
		['a starting point names no map record', { origins: [{ ...origin('a', 12.97, 77.59), osm: 'somewhere' }] }, 'origins: a does not name its OpenStreetMap record'],
		['a starting point is off the map', { origins: [origin('a', 16, 77.59)] }, 'origins: a is off the map'],
		['starting points come before the map area', { mapBox: null, origins: [origin('a', 12.97, 77.59)] }, 'origins: listed before the map area is worked out'],
		['two starting points share an id', { origins: [origin('a', 12.97, 77.59), origin('a', 13.2, 77.59)] }, 'origins: two starting points share an id'],
		['a data layer has no licence', { data: [{ layer: 'roads', source: 'Geofabrik', url: 'https://download.geofabrik.de/', version: '2026-12-26', retrieved: '2026-12-27', licence: '', checksum: `sha256:${'a'.repeat(64)}` }] }, 'data: roads does not say where it came from'],
		['a data layer has no checksum', { data: [{ layer: 'roads', source: 'Geofabrik', url: 'https://download.geofabrik.de/', version: '2026-12-26', retrieved: '2026-12-27', licence: 'ODbL', checksum: 'none' }] }, 'data: roads has no checksum'],
		['a data layer was downloaded in the future', { data: [{ layer: 'roads', source: 'Geofabrik', url: 'https://download.geofabrik.de/', version: '2026-12-26', retrieved: '2027-01-02', licence: 'ODbL', checksum: `sha256:${'a'.repeat(64)}` }] }, 'data: roads has no valid download date']
	])('%s', (_, change, problem) => {
		expect(regionProblems(altered(change), today)).toEqual([problem]);
	});

	test('but a region with well-spaced starting points and a complete data record passes', () => {
		const good = altered({
			origins: [origin('a', 12.97, 77.59), origin('b', 13.02, 77.59)],
			data: [{ layer: 'roads', source: 'Geofabrik', url: 'https://download.geofabrik.de/', version: '2026-12-26', retrieved: '2026-12-27', licence: 'ODbL 1.0', checksum: `sha256:${'a'.repeat(64)}` }]
		});
		expect(regionProblems(good, today)).toEqual([]);
	});
});

describe('which region a town uses', () => {
	test('a suburb uses its city, and a far town uses none', () => {
		expect(homeRegion({ lat: 17.49, lon: 78.39 })?.id).toBe('hyderabad'); // Kukatpally
		expect(homeRegion({ lat: 17.98, lon: 79.6 })).toBeNull(); // Warangal
		expect(homeRegion({ lat: 12.97, lon: 77.59 })?.id).toBe('bengaluru');
		expect(homeRegion({ lat: 12.97, lon: 77.59 }, [])).toBeNull();
	});
});
