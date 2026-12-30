import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { regions } from '#content/regions.ts';
import { destinations } from '#content/destinations/index.ts';
import type { GeoPoint } from '#lib/core/contracts.ts';
import type { RegionDarkness } from '#lib/map/darkness.ts';
import { darknessAtPoint, readGrid, type DarknessGrid } from '#lib/map/grid.ts';
import { defaults, fromHash, readSpot, rememberedSpot, rememberSpot, toHash } from '#lib/plan/choices.ts';
import { openInputs, SPOT_ID } from '#lib/plan/open.ts';
import { plan, planOpen } from '#lib/planner/plan.ts';
import type { OpenSite, PlanWorld, Recommendation } from '#lib/planner/types.ts';
import { phrases, steps, TECHNICAL, whyNot } from '#lib/planner/words.ts';
import { areaName, areasWithin, cautionWords, type RegionAreas } from '#lib/regions/areas.ts';
import { regionFiles } from '#lib/regions/files.ts';
import { encodeLine, spotMinutes, type AreaTrip, type TravelFile } from '#lib/regions/travel.ts';
import { atlas, invented, noon, ORIGIN, region, request, trip, weather, world } from './fixtures/invented-world.ts';

// Phase 11: a plan whatever checked places there are. The darkest areas trips reach, and a spot the person chooses.

const content = (path: string) => JSON.parse(readFileSync(new URL(`../src/content/regions/${path}`, import.meta.url), 'utf8'));
const planned = regions.filter(({ id }) => regionFiles(id));

function gridOf(regionId: string): DarknessGrid {
	const darkness = content(`${regionId}/darkness.json`) as RegionDarkness;
	const bytes = readFileSync(new URL(`../src/content/regions/${regionId}/${darkness.grid!.file}`, import.meta.url));
	return readGrid(darkness.grid!, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), darkness.change);
}

function memory() {
	const kept = new Map<string, string>();
	return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } as unknown as Storage;
}

describe("each region's dark areas", () => {
	test('every starting point has a darkest area for each limit and way of travelling, and each is in the areas file', async () => {
		for (const r of planned) {
			const files = regionFiles(r.id)!;
			const areas = (await files.areas())!;
			expect(areas.limits).toEqual([45, 90, 180]);
			for (const group of new Set(r.origins.map(({ group }) => group))) {
				const file = await files.travel(group);
				for (const origin of r.origins.filter((o) => o.group === group)) {
					for (const mode of r.modes) {
						const trips = areasWithin(file, origin.id, mode, 360);
						expect(trips.flatMap(({ within }) => within).toSorted((a, b) => a - b), `${origin.id} ${mode}`).toEqual([45, 90, 180]);
						for (const { area, minutes, within } of trips) {
							expect(areas.areas[area], area).toBeDefined();
							expect(minutes).toBeLessThanOrEqual(Math.min(...within));
						}
						expect(areasWithin(file, origin.id, mode, 45)).toHaveLength(1);
					}
				}
			}
		}
	});

	test('the grid gives each area the change since 2014 worked out for its square', async () => {
		for (const r of planned) {
			const grid = gridOf(r.id);
			const areas = (await regionFiles(r.id)!.areas())!;
			for (const [id, area] of Object.entries(areas.areas)) expect(darknessAtPoint(grid, area.at)?.change, id).toEqual(area.darkness.change);
		}
	});

	test('no area shares an id with a destination or with the spot', async () => {
		const ids = new Set(destinations.map(({ id }) => id));
		for (const r of planned) for (const id of Object.keys((await regionFiles(r.id)!.areas())!.areas)) expect(ids.has(id) || id === SPOT_ID).toBe(false);
		expect(ids.has(SPOT_ID)).toBe(false);
	});
});

describe('the darkness grid', () => {
	test('gives the atlas value at each lead, as the pipeline read it from the atlas itself, to within 0.03%', () => {
		for (const r of planned) {
			const grid = gridOf(r.id);
			const leads = JSON.parse(readFileSync(new URL(`../research/generated/${r.id}/darkness-leads.json`, import.meta.url), 'utf8')).leads as {
				id: string;
				at: GeoPoint;
				brightness: number;
				timesNatural: number;
				band: number;
				second: number;
			}[];
			expect(leads.length).toBeGreaterThan(5);
			for (const lead of leads) {
				const found = darknessAtPoint(grid, lead.at)!;
				// The second model is kept as a ratio in one byte: steps of 3.7%.
				expect(Math.abs(found.second! / lead.second - 1), lead.id).toBeLessThan(0.02 + 0.5e-3 / lead.second);
				expect(Math.abs(found.brightness / lead.brightness - 1), lead.id).toBeLessThan(0.0003 + 0.5e-3 / lead.brightness);
				expect(Math.abs(found.timesNatural / lead.timesNatural - 1), lead.id).toBeLessThan(0.006);
				expect(found.band, lead.id).toBe(lead.band);
			}
		}
	});

	test('has nothing outside its own area, and refuses a file of the wrong size', () => {
		const grid = gridOf('hyderabad');
		expect(darknessAtPoint(grid, { lat: 12.97, lon: 77.59 })).toBeNull();
		expect(() => readGrid(grid.layout, new ArrayBuffer(10), { fromYear: 2014, toYear: 2025 })).toThrow(/not \d+/);
	});
});

describe('names and cautions', () => {
	test('an area is named by a town or village near its middle, or by how far one is', () => {
		expect(areaName({ near: { name: 'Devupalle', km: 2.2 } })).toBe('Around Devupalle');
		expect(areaName({ near: { name: 'Vankeshwaram', km: 13.4 } })).toBe('13 km from Vankeshwaram');
	});
	test('restricted land nearby says what to do', () => {
		expect(cautionWords({ name: 'Amrabad Tiger Reserve', kind: 'tiger reserve', km: 2.6 })).toBe(
			'The map marks Amrabad Tiger Reserve, a tiger reserve, about 3 km away: do not go into it at night unless you have booked an official stay'
		);
		expect(cautionWords({ name: null, kind: 'military land', km: 1.2 })).toBe('The map marks military land about 1 km away: never go onto it');
	});
});

/** A square around a point, as a reachable area, d degrees from it each way. */
const squareAround = ({ lat, lon }: GeoPoint, d: number) =>
	encodeLine(
		[
			{ lat: lat - d, lon: lon - d },
			{ lat: lat - d, lon: lon + d },
			{ lat: lat + d, lon: lon + d },
			{ lat: lat + d, lon: lon - d },
			{ lat: lat - d, lon: lon - d }
		],
		3
	);

const AREA = { lat: 12.6, lon: 77.3 };
const NEAR_AREA = { lat: 12.9, lon: 77.5 };

function travelFile(): TravelFile {
	const nearTrip: AreaTrip = { ...trip(40), area: 'area-1285-7745', within: [45, 90] };
	const darkTrip: AreaTrip = { ...trip(150), area: 'area-1255-7725', within: [180], route: encodeLine([ORIGIN.at, AREA], 5) };
	return {
		group: 'invented',
		minutes: [15, 30],
		reach: { [ORIGIN.id]: { car: [[[squareAround(ORIGIN.at, 0.05)]], [[squareAround(ORIGIN.at, 0.2), squareAround({ lat: 13.1, lon: 77.7 }, 0.02)]]] } },
		destinations: {},
		areas: { [ORIGIN.id]: { car: [nearTrip, darkTrip] } },
		layers: {}
	};
}

const AREAS: RegionAreas = {
	limits: [45, 90, 180],
	layers: {},
	areas: {
		'area-1285-7745': { near: { name: 'Nearby Village', km: 1.2 }, at: NEAR_AREA, road: NEAR_AREA, box: { west: 77.45, south: 12.85, east: 77.5, north: 12.9 }, darkness: atlas(0.4), cautions: [] },
		'area-1255-7725': {
			near: { name: 'Dark Village', km: 3 },
			at: AREA,
			road: { lat: 12.61, lon: 77.31 },
			box: { west: 77.25, south: 12.55, east: 77.3, north: 12.6 },
			darkness: atlas(0.01),
			cautions: [{ name: 'Invented Sanctuary', kind: 'wildlife sanctuary', km: 2.4 }]
		}
	}
};

describe("a spot's trip, read from the reachable areas", () => {
	test('is between the step that first reaches it and the one before', () => {
		const file = travelFile();
		expect(spotMinutes(file, ORIGIN.id, 'car', { lat: 12.98, lon: 77.6 })).toEqual({ fewest: 0, most: 15 });
		expect(spotMinutes(file, ORIGIN.id, 'car', { lat: 13.1, lon: 77.7 })).toBeNull(); // in the second area's hole
		expect(spotMinutes(file, ORIGIN.id, 'car', { lat: 13.12, lon: 77.6 })).toEqual({ fewest: 15, most: 30 });
		expect(spotMinutes(file, ORIGIN.id, 'car', { lat: 14, lon: 77.6 })).toBeNull();
		expect(spotMinutes(file, ORIGIN.id, 'two-wheeler', { lat: 12.98, lon: 77.6 })).toBeNull();
	});

	test("from each region's own starting points, a point next door takes 15 minutes at most", async () => {
		for (const r of planned) {
			const origin = r.origins[0]!;
			const file = await regionFiles(r.id)!.travel(origin.group);
			expect(spotMinutes(file, origin.id, 'car', { lat: origin.at.lat + 0.002, lon: origin.at.lon })).toEqual({ fewest: 0, most: 15 });
		}
	});
});

const NIGHT = '2027-01-08'; // a Friday, near new Moon
const clear = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { fetchedAt: noon(NIGHT), hours: weather(NIGHT) }]));

function openWorld(longest = 240, spot: GeoPoint | null = null) {
	const base: PlanWorld = { ...world([], [NIGHT], noon(NIGHT)), forecasts: clear(['area-1285-7745', 'area-1255-7725']) };
	return openInputs({
		world: base,
		originId: ORIGIN.id,
		mode: 'car',
		longest,
		travel: travelFile(),
		areas: AREAS,
		spot: spot ? { at: spot, darkness: atlas(0.03), forecast: { fetchedAt: noon(NIGHT), hours: weather(NIGHT) } } : null
	});
}

const allWords = (r: Recommendation) => [...r.reasons, ...r.limitations, ...r.factors.map(({ sentence }) => sentence), ...r.itinerary.flatMap(({ text, items }) => [text, ...items])];

describe('the plan for areas and a spot', () => {
	test('each area gets its best night, nearest choice first, as an area nobody has checked', () => {
		const { world: built, sites } = openWorld();
		expect(sites.map(({ id, name, within }) => [id, name, within])).toEqual([
			['area-1285-7745', 'Around Nearby Village', [45, 90]],
			['area-1255-7725', 'Around Dark Village', [180]]
		]);
		const result = planOpen(request(NIGHT), built, sites);
		if (!result.ok) throw new Error(result.problems.join(' '));
		const [near, dark] = result.recommendations as [Recommendation, Recommendation];
		expect([near.kind, dark.kind]).toEqual(['area', 'area']);
		expect(near.reasons[0]).toBe('The darkest area within 45 minutes');
		expect(dark.reasons).toContain('Excellent darkness');
		expect(dark.limitations.slice(0, 3)).toEqual([
			phrases.areaUnchecked,
			'The map marks Invented Sanctuary, a wildlife sanctuary, about 2 km away: do not go into it at night unless you have booked an official stay',
			'Hills could block part of the view: it depends where you stop'
		]);
		expect(dark.limitations).not.toContain(phrases.hoursUnknown);
		const arrive = dark.itinerary.find(({ kind }) => kind === 'arrive')!;
		expect(arrive.text).toMatch(/^Reach the area around Dark Village around \d{1,2}(:\d{2})?\s[ap]m\. Stop only where you are allowed to be at night/);
		const before = dark.itinerary.find(({ kind }) => kind === 'before-you-go')!;
		expect(before.items.slice(0, 3)).toEqual([steps.areaStop, dark.limitations[1], steps.askFirst]);
		expect(before.liveTraffic).toEqual({ lat: 12.61, lon: 77.31 });
	});

	test('a shorter longest trip keeps only the areas within it', () => {
		expect(openWorld(45).sites.map(({ id }) => id)).toEqual(['area-1285-7745']);
		expect(openWorld(90).sites.map(({ id }) => id)).toEqual(['area-1285-7745']);
	});

	test("the person's spot is planned from the reachable areas, and says what is not known", () => {
		const { world: built, sites, spotTrip } = openWorld(15, { lat: 13.12, lon: 77.6 });
		expect(spotTrip).toMatchObject({ minutes: 30, fewestMinutes: 15, km: null, cityKm: null });
		const spot = sites.at(-1)!;
		expect(spot).toMatchObject({ kind: 'spot', id: SPOT_ID, name: 'Your spot' });
		const result = planOpen(request(NIGHT, NIGHT, { maxMinutes: 15 }), built, [spot]);
		if (!result.ok) throw new Error(result.problems.join(' '));
		const [mine] = result.recommendations as [Recommendation];
		expect(mine.kind).toBe('spot');
		expect(mine.factors.find(({ name }) => name === 'travel')!.sentence).toBe('Between 15 minutes and 30 minutes on clear roads by car, read from the travel map.');
		expect(mine.limitations).toEqual(
			expect.arrayContaining([phrases.spotUnchecked, phrases.spotRoute, 'Up to 30 minutes away, more than your limit of 15 minutes', 'Hills could block part of the view: not worked out for your own spot'])
		);
		expect(mine.itinerary.find(({ kind }) => kind === 'arrive')!.text).toMatch(/^Arrive at your spot around/);
		expect(mine.itinerary.find(({ kind }) => kind === 'before-you-go')!.items[0]).toBe(steps.spotAllowed);
	});

	test('leaving in the evening rush for a spot says traffic is not worked out, rather than guessing', () => {
		// A Monday from 5 pm: the moonless window starts early in January, so the trip leaves in the rush.
		const { world: built, sites } = openWorld(240, { lat: 13.12, lon: 77.6 });
		const result = planOpen(request('2027-01-11'), { ...built, forecasts: { [SPOT_ID]: { fetchedAt: noon('2027-01-11'), hours: weather('2027-01-11') } } }, sites.filter(({ kind }) => kind === 'spot'));
		if (!result.ok) throw new Error(result.problems.join(' '));
		const leave = result.recommendations[0]!.itinerary.find(({ kind }) => kind === 'leave')!;
		expect(leave.time!.getTime()).toBeLessThan(new Date('2027-01-11T14:30:00Z').getTime()); // before 8 pm in India
		expect(leave.items).toContain('Leaving in the evening rush: allow extra time for traffic in the city, not worked out for your own spot.');
	});

	test('a spot up to 3 hours away is planned only when the person says they are staying there (decision D8)', () => {
		const { world: built, sites } = openWorld(240, { lat: 13.12, lon: 77.6 });
		const far = { ...built, trips: { ...built.trips, [ORIGIN.id]: { ...built.trips[ORIGIN.id], [SPOT_ID]: { car: { ...built.trips[ORIGIN.id]![SPOT_ID]!.car!, minutes: 180, fewestMinutes: 165 } } } } };
		const spot = sites.filter(({ kind }) => kind === 'spot');
		for (const overnight of ['either', 'no'] as const) {
			const result = planOpen(request(NIGHT, NIGHT, { overnight }), far, spot);
			if (!result.ok) throw new Error(result.problems.join(' '));
			expect(result.recommendations).toEqual([]);
			expect(result.whyNot).toEqual([{ destinationId: SPOT_ID, name: 'Your spot', reason: whyNot.spotNeedsStay }]);
		}
		const staying = planOpen(request(NIGHT, NIGHT, { overnight: 'yes' }), far, spot);
		if (!staying.ok) throw new Error(staying.problems.join(' '));
		expect(staying.recommendations[0]!.itinerary.map(({ kind }) => kind)).toContain('stay');
	});

	test('uses plain words, and is the same every time', () => {
		const { world: built, sites } = openWorld(240, { lat: 13.12, lon: 77.6 });
		const result = planOpen(request(NIGHT), built, sites);
		if (!result.ok) throw new Error(result.problems.join(' '));
		expect(result.recommendations).toHaveLength(3);
		for (const r of result.recommendations) for (const line of allWords(r)) for (const word of TECHNICAL) expect(line.toLowerCase(), line).not.toContain(word);
		expect(JSON.stringify(planOpen(request(NIGHT), built, sites))).toBe(JSON.stringify(result));
	});

	test('an area with no trip, or no night, says why, and checked places are never mixed in', () => {
		const place = invented('open-test-camp');
		const { world: built, sites } = openWorld();
		const withPlace = { ...built, destinations: [place], trips: { [ORIGIN.id]: { ...built.trips[ORIGIN.id], [place.id]: { car: trip(30) } } } };
		const missing: OpenSite = { ...sites[0]!, id: 'area-1-1', name: 'Around Nowhere' };
		const cloudy = { ...withPlace, forecasts: { ...withPlace.forecasts, 'area-1255-7725': { fetchedAt: noon(NIGHT), hours: weather(NIGHT, () => ({ cloudPct: 95 })) } } };
		const result = planOpen(request(NIGHT), cloudy, [...sites, missing]);
		if (!result.ok) throw new Error(result.problems.join(' '));
		expect(result.recommendations.map(({ destinationId }) => destinationId)).toEqual(['area-1285-7745']);
		expect(result.whyNot).toEqual([
			{ destinationId: 'area-1255-7725', name: 'Around Dark Village', night: NIGHT, reason: 'Cloudy all night' },
			{ destinationId: 'area-1-1', name: 'Around Nowhere', reason: 'No route found from Invented Origin' }
		]);
		const checked = plan(request(NIGHT), withPlace);
		if (!checked.ok) throw new Error(checked.problems.join(' '));
		expect(checked.recommendations.map(({ destinationId, kind }) => [destinationId, kind])).toEqual([[place.id, 'checked']]);
	});
});

describe("the person's spot in the choices", () => {
	test('reads a position as maps apps copy it, to about 100 m, only inside the map area', () => {
		expect(readSpot('13.12345, 77.6', region)).toEqual({ lat: 13.123, lon: 77.6 });
		expect(readSpot(' 13.12 77.61 ', region)).toEqual({ lat: 13.12, lon: 77.61 });
		expect(readSpot('17.385, 78.487', region)).toBeNull();
		expect(readSpot('Kukatpally', region)).toBeNull();
		expect(readSpot('13.1; 77.6', region)).toBeNull();
	});

	test('travels in the address after "#", and a spot outside the map area is dropped', () => {
		const choices = { ...defaults(region), origin: ORIGIN.id, spot: { lat: 13.123, lon: 77.6 } };
		expect(toHash(choices)).toContain('spot=13.123%2C77.6');
		expect(fromHash(toHash(choices), region).spot).toEqual({ lat: 13.123, lon: 77.6 });
		expect(fromHash('spot=40.1,10.2', region).spot).toBeUndefined();
		expect(toHash(defaults(region))).not.toContain('spot');
	});

	test('is remembered on this device only for its own region, and can be forgotten', () => {
		const storage = memory();
		rememberSpot(region.id, { lat: 13.123, lon: 77.6 }, storage);
		expect(rememberedSpot(region, storage)).toEqual({ lat: 13.123, lon: 77.6 });
		expect(rememberedSpot({ ...region, id: 'elsewhere' }, storage)).toBeNull();
		rememberSpot(region.id, null, storage);
		expect(rememberedSpot(region, storage)).toBeNull();
	});
});
