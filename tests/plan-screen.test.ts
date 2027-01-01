import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import { regions } from '#content/regions.ts';
import bengaluruDarkness from '#content/regions/bengaluru/darkness.json' with { type: 'json' };
import type { Region } from '#lib/core/contracts.ts';
import { kmBetween } from '#lib/core/location.ts';
import { planLayers, routeData, zoneLabels } from '#lib/map/plan.ts';
import { defaults, fromHash, longestChoices, LONGEST_STAY, nightsFor, rememberedStart, rememberStart, requestFor, toHash, type Choices } from '#lib/plan/choices.ts';
import { trafficLinks, onAppleDevice } from '#lib/plan/traffic.ts';
import * as words from '#lib/plan/words.ts';
import { assembleWorld, worldFor } from '#lib/plan/world.ts';
import { plan } from '#lib/planner/plan.ts';
import { PLAN_RULES } from '#lib/planner/rules.ts';
import type { Plan } from '#lib/planner/types.ts';
import { phrases, TECHNICAL } from '#lib/planner/words.ts';
import { regionFiles } from '#lib/regions/files.ts';
import { nearestOrigin, PLAN_FROM_KM, planningRegions, regionById } from '#lib/regions/regions.ts';
import { decodeLine, encodeLine, reachAreas, routeOf, simplify, travelProblems, tripsFrom, type TravelFile } from '#lib/regions/travel.ts';
import OpenCard from '#lib/ui/OpenCard.svelte';
import PlaceList from '#lib/ui/PlaceList.svelte';
import PlanResults from '#lib/ui/PlanResults.svelte';
import StarMeter from '#lib/ui/StarMeter.svelte';
import TripPlan from '#lib/ui/TripPlan.svelte';
import { atlas, flat, invented, noon, ORIGIN, region as inventedRegion, request, trip, world } from './fixtures/invented-world.ts';

// The Plan screen (docs/ROADMAP.md, Phase 8): the region's files, starting points, choices, links to maps apps,
// the map's own layers, and plain words outside "Details". Every destination here is invented, and named so.

const bengaluru = regionById('bengaluru');
const files = regionFiles('bengaluru')!;
const MONDAY = new Date('2027-01-04T06:30:00Z'); // noon in India
const at = (date: string, time = '12:00') => new Date(`${date}T${time}:00+05:30`);

function memory() {
	const kept = new Map<string, string>();
	const store = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key)
	};
	return { storage: store as unknown as Storage, kept };
}

describe('travel files', () => {
	test("decode Google's own example of an encoded line, and encode it back", () => {
		const points = decodeLine('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
		expect(points).toEqual([
			{ lat: 38.5, lon: -120.2 },
			{ lat: 40.7, lon: -120.95 },
			{ lat: 43.252, lon: -126.453 }
		]);
		expect(encodeLine(points, 5)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
		expect(() => decodeLine('_p~iF~ps|U_', 5)).toThrow();
	});

	test("every starting point's group has a travel file, made by the pipeline, that the screen can use", async () => {
		const groups = [...new Set(bengaluru.origins.map(({ group }) => group))];
		expect(groups.length).toBeGreaterThan(10);
		for (const group of groups) {
			const file = await files.travel(group);
			const ids = bengaluru.origins.filter((origin) => origin.group === group).map(({ id }) => id);
			expect(file.group).toBe(group);
			expect(travelProblems(file, ids), group).toEqual([]);
			expect(Object.keys(file.reach).toSorted()).toEqual(ids.toSorted());
		}
		await expect(files.travel('nowhere')).rejects.toThrow();
	});

	test("each starting point lies inside its own 45-minute area, which lies inside the 3-hour area, inside the region's map", async () => {
		const inside = (point: [number, number], ring: [number, number][]) => {
			let within = false;
			for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				const [xi, yi] = ring[i]!;
				const [xj, yj] = ring[j]!;
				if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) within = !within;
			}
			return within;
		};
		const box = bengaluru.mapBox!;
		for (const origin of bengaluru.origins.filter((_, i) => i % 9 === 0)) {
			const file = await files.travel(origin.group);
			for (const mode of bengaluru.modes) {
				const zones = reachAreas(file, origin.id, mode, [45, 180].map((minutes) => ({ minutes, label: words.zoneLabel(minutes) })));
				expect(zones.features.map(({ properties }) => properties.minutes)).toEqual([45, 180]);
				const [near, far] = zones.features.map(({ geometry }) => geometry.coordinates);
				expect(near!.some(([outline]) => inside([origin.at.lon, origin.at.lat], outline!)), `${origin.id} ${mode}`).toBe(true);
				const nearPoints = near!.flatMap(([outline]) => outline!);
				const farOutlines = far!.map(([outline]) => outline!);
				const outsideFar = nearPoints.filter((point) => !farOutlines.some((outline) => inside(point, outline)));
				expect(outsideFar.length / nearPoints.length, `${origin.id} ${mode}`).toBeLessThan(0.02);
				for (const piece of far!) {
					for (const ring of piece) {
						expect(ring[0]).toEqual(ring.at(-1)); // closed, as the map needs
						for (const [lon, lat] of ring) expect(lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north).toBe(true);
					}
				}
			}
		}
	});

	test('outlines are drawn simpler, never further from the truth than asked', () => {
		const wiggly: [number, number][] = Array.from({ length: 101 }, (_, i) => [i / 100, (i % 2) * 0.001]);
		const simpler = simplify(wiggly, 0.004);
		expect(simpler).toEqual([[0, 0], [1, 0]]);
		expect(simplify(wiggly, 0.0005).length).toBe(101);
		expect(simplify(wiggly, 0)).toBe(wiggly);
	});

	test('trips and routes, once the pipeline adds them, reach the planner without their routes', () => {
		const route = encodeLine([ORIGIN.at, { lat: 12.6, lon: 77.4 }], 5);
		const file: TravelFile = {
			group: 'invented',
			minutes: [15, 30],
			reach: { [ORIGIN.id]: { car: [[['??']], [['??']]] } },
			destinations: { [ORIGIN.id]: { 'invented-camp': { car: { ...trip(60), route } } } },
			layers: {}
		};
		expect(tripsFrom(file, ORIGIN.id)).toEqual({ 'invented-camp': { car: trip(60) } });
		expect(routeOf(file, ORIGIN.id, 'invented-camp', 'car')).toEqual([ORIGIN.at, { lat: 12.6, lon: 77.4 }]);
		expect(routeOf(file, ORIGIN.id, 'invented-camp', 'two-wheeler')).toBeNull();
		expect(travelProblems(file, [ORIGIN.id])).toEqual([]);
		const broken = structuredClone(file);
		broken.destinations[ORIGIN.id]!['invented-camp']!.car = { ...trip(60), cityKm: 900, closures: [{ road: 'NH 1', from: '25:00', until: '06:00' }] };
		expect(travelProblems(broken, [ORIGIN.id])).toHaveLength(2);
		expect(travelProblems(file, [ORIGIN.id, 'missing-origin'])).toEqual(['reach: missing-origin is missing']);
	});
});

describe('starting points', () => {
	const some = bengaluru.origins[20]!;
	const near = (km: number) => ({ lat: some.at.lat, lon: some.at.lon + km / (111.32 * Math.cos((some.at.lat * Math.PI) / 180)) });

	test('"Use my location" picks the nearest starting neighbourhood, and nothing beyond 10 km', () => {
		expect(nearestOrigin(some.at)?.origin.id).toBe(some.id);
		const found = nearestOrigin(near(1));
		expect(found && kmBetween(found.origin.at, near(1))).toBeLessThanOrEqual(kmBetween(some.at, near(1)));
		expect(nearestOrigin({ lat: 15.3, lon: 75.1 })).toBeNull();
		expect(nearestOrigin({ lat: 17.38, lon: 78.46 })?.region.id).toBe('hyderabad');
		expect(PLAN_FROM_KM).toBe(10);
	});

	test('only regions with starting neighbourhoods can be planned', () => {
		expect(planningRegions().map(({ id }) => id)).toEqual(['hyderabad', 'bengaluru']);
		expect(planningRegions([{ ...bengaluru, origins: [] }])).toEqual([]);
		expect(regionFiles('atlantis')).toBeNull();
	});

	test('the device keeps the neighbourhood, never coordinates, and only one the region knows', () => {
		const { storage, kept } = memory();
		rememberStart('bengaluru', some.id, storage);
		expect([...kept.values()]).toEqual([JSON.stringify({ regionId: 'bengaluru', originId: some.id })]);
		expect(rememberedStart(bengaluru, storage)).toBe(some.id);
		expect(rememberedStart(regionById('hyderabad'), storage)).toBeNull();
		storage.setItem('cosmos:start', '{"regionId":"bengaluru","originId":"not-a-place"}');
		expect(rememberedStart(bengaluru, storage)).toBeNull();
		storage.setItem('cosmos:start', 'not json');
		expect(rememberedStart(bengaluru, storage)).toBeNull();
		const refusing = { getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
		expect(() => rememberStart('bengaluru', some.id, refusing)).not.toThrow();
	});
});

describe('choices', () => {
	test.each([
		['a Monday', '2027-01-04', '2027-01-08', '2027-01-09'],
		['a Friday', '2027-01-08', '2027-01-08', '2027-01-09'],
		['a Saturday', '2027-01-09', '2027-01-09', '2027-01-09'],
		['a Sunday', '2027-01-10', '2027-01-15', '2027-01-16']
	])('"This weekend" on %s means the coming Friday and Saturday evenings', (_, today, from, to) => {
		expect(nightsFor({ when: 'weekend', from: null, to: null }, at(today))).toEqual({ from, to });
	});

	test('the other choices of dates', () => {
		const none = { from: null, to: null };
		expect(nightsFor({ when: 'tonight', ...none }, MONDAY)).toEqual({ from: '2027-01-04', to: '2027-01-04' });
		// At 1 am on Saturday the night is still Friday's.
		expect(nightsFor({ when: 'tonight', ...none }, at('2027-01-09', '01:00'))).toEqual({ from: '2027-01-08', to: '2027-01-08' });
		expect(nightsFor({ when: 'weekend', ...none }, at('2027-01-09', '01:00'))).toEqual({ from: '2027-01-08', to: '2027-01-09' });
		expect(nightsFor({ when: 'tomorrow', ...none }, MONDAY)).toEqual({ from: '2027-01-05', to: '2027-01-05' });
		expect(nightsFor({ when: 'week', ...none }, MONDAY)).toEqual({ from: '2027-01-04', to: '2027-01-10' });
		const dates = (from: string | null, to: string | null) => nightsFor({ when: 'dates', from, to }, MONDAY);
		expect(dates('2027-01-06', '2027-01-08')).toEqual({ from: '2027-01-06', to: '2027-01-08' });
		expect(dates('2027-01-06', '2027-02-05')).toEqual({ from: '2027-01-06', to: '2027-02-05' }); // 31 nights
		for (const [from, to] of [['2027-01-03', '2027-01-05'], ['2027-01-08', '2027-01-06'], ['2027-01-06', '2027-02-06'], ['2027-02-30', '2027-03-01'], [null, null], ['2028-02-01', '2028-02-02']]) {
			expect(dates(from!, to!), `${from} ${to}`).toBeNull();
		}
	});

	test('the longest trips are where the time bands end, and the last needs a stay', () => {
		expect(longestChoices(bengaluru)).toEqual([45, 90, 180, LONGEST_STAY]);
		expect(LONGEST_STAY).toBeGreaterThan(PLAN_RULES.travel.stayFrom);
		expect(words.longestWords(90, PLAN_RULES.travel.stayFrom)).toBe('Up to 1 hour 30 minutes');
		expect(words.longestWords(LONGEST_STAY, PLAN_RULES.travel.stayFrom)).toBe('Up to 6 hours, staying the night');
	});

	test("become the planner's request, which waits for a starting point and good dates", () => {
		const start = bengaluru.origins[0]!.id;
		const choices: Choices = { ...defaults(bengaluru), origin: start, when: 'week' };
		expect(requestFor({ ...choices, origin: null }, bengaluru, MONDAY)).toBeNull();
		expect(requestFor({ ...choices, when: 'dates', from: '2027-01-01', to: '2027-01-02' }, bengaluru, MONDAY)).toBeNull();
		expect(requestFor(choices, bengaluru, MONDAY)).toEqual({
			regionId: 'bengaluru',
			originId: start,
			mode: 'car',
			timeline: { from: '2027-01-04', to: '2027-01-10' },
			maxMinutes: 180,
			goal: 'any',
			overnight: 'either',
			now: MONDAY
		});
		expect(requestFor({ ...choices, priority: 'darkest' }, bengaluru, MONDAY)?.weights).toEqual(PLAN_RULES.rank.presets.darkest);
		expect(requestFor({ ...choices, goal: 'meteor-shower:quadrantids:2027-01-03' }, bengaluru, MONDAY)?.goal).toEqual({ eventId: 'meteor-shower:quadrantids:2027-01-03' });
	});

	test('travel in the address after "#", and only sensible values come back', () => {
		const choices: Choices = { ...defaults(bengaluru), origin: bengaluru.origins[3]!.id, when: 'dates', from: '2027-01-06', to: '2027-01-08', mode: 'two-wheeler', longest: 90, goal: 'milky-way', overnight: 'no', priority: 'shorter' };
		const hash = toHash(choices);
		expect(hash).not.toMatch(/\d+\.\d{3}/); // no coordinates
		expect({ ...defaults(bengaluru), ...fromHash(`#${hash}`, bengaluru) }).toEqual(choices);
		expect(fromHash('#start=nowhere&when=always&by=bus&longest=1000&see=<script>&stay=maybe&matters=money&from=x', bengaluru)).toEqual({});
		expect(fromHash('#see=lunar-eclipse:2028-12-31', bengaluru)).toEqual({ goal: 'lunar-eclipse:2028-12-31' });
		expect(fromHash('#when=week&from=2027-01-06&to=2027-01-08', bengaluru)).toEqual({ when: 'week' });
	});
});

describe('Check live traffic', () => {
	test("opens the person's own maps app with only the destination, never where they start", () => {
		const place = { lat: 12.970001234, lon: 77.59 };
		expect(trafficLinks(place, 'car', false)).toEqual({ google: 'https://www.google.com/maps/dir/?api=1&destination=12.97%2C77.59&travelmode=driving', apple: null });
		expect(trafficLinks(place, 'two-wheeler', true)).toEqual({
			google: 'https://www.google.com/maps/dir/?api=1&destination=12.97%2C77.59&travelmode=two-wheeler',
			apple: 'https://maps.apple.com/directions?destination=12.97,77.59&mode=driving'
		});
		for (const link of Object.values(trafficLinks(place, 'car', true))) expect(link).not.toMatch(/origin|source|saddr/);
	});

	test('offers Apple Maps on Apple devices only', () => {
		expect(onAppleDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)')).toBe(true);
		expect(onAppleDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(true);
		expect(onAppleDevice('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe(false);
	});
});

describe("the map's own layers", () => {
	test('draw only from Cosmos\'s own lines and route, so they cannot add a border or a name', () => {
		const layers = planLayers();
		expect(new Set(layers.map((layer) => ('source' in layer ? layer.source : null)))).toEqual(new Set(['zones', 'zone-labels', 'areas', 'route']));
		for (const layer of layers) expect('source-layer' in layer).toBe(false);
		const labels = layers.filter(({ type }) => type === 'symbol');
		expect(labels.map((layer) => (layer.type === 'symbol' ? layer.layout?.['text-field'] : null))).toEqual([['get', 'label']]);
	});

	test('each line is labelled at the top of its own area', () => {
		const square = (size: number): [number, number][] => [[0, 0], [size, 0], [size, size], [0, size], [0, 0]];
		const zones = { type: 'FeatureCollection' as const, features: [45, 90].map((minutes, i) => ({ type: 'Feature' as const, properties: { minutes, label: words.zoneLabel(minutes) }, geometry: { type: 'MultiPolygon' as const, coordinates: [[square(i + 1)]] } })) };
		expect(zoneLabels(zones)).toMatchObject({ features: [{ properties: { label: '45 min' }, geometry: { coordinates: [1, 1] } }, { properties: { label: '1 h 30 min' }, geometry: { coordinates: [2, 2] } }] });
		// When the top of a line is off screen, its label moves to the highest point still in view, or goes.
		const below = (lat: number) => ([, y]: [number, number]) => y <= lat;
		expect(zoneLabels(zones, below(1.5))).toMatchObject({ features: [{ geometry: { coordinates: [1, 1] } }, { geometry: { coordinates: [0, 0] } }] });
		expect(zoneLabels(zones, below(-1)).features).toEqual([]);
	});

	test('the route is a line of the given points, longitude first, and nothing when there is none', () => {
		expect(routeData([{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }])).toMatchObject({ features: [{ geometry: { type: 'LineString', coordinates: [[2, 1], [4, 3]] } }] });
		expect(routeData(null)).toEqual({ type: 'FeatureCollection', features: [] });
	});

	test('the legend says what each line means, in the order drawn', () => {
		expect(words.zoneLegend([45, 90, 180])).toBe('45 minutes, 1 hour 30 minutes and 3 hours');
		expect(words.zoneLegend([45])).toBe('45 minutes');
		expect([45, 90, 180].map(words.zoneLabel)).toEqual(['45 min', '1 h 30 min', '3 h']);
	});
});

describe("the planner's world, from the region's files", () => {
	test('takes trips for the chosen starting point, and darkness and hills for every destination', () => {
		const place = invented('world-test-camp');
		const file: TravelFile = { group: 'invented', minutes: [15], reach: {}, destinations: { [ORIGIN.id]: { [place.id]: { car: trip(50) } } }, layers: {} };
		const darkness = { ...(bengaluruDarkness as never as object), destinations: { [place.id]: atlas(0.05) } } as never;
		const horizon = { notice: 'n', disclaimer: 'd', method: 'm', eyeM: 1.6, destinations: { [place.id]: flat() } };
		const built = assembleWorld({ region: inventedRegion, destinations: [place], originId: ORIGIN.id, travel: file, darkness, horizon, forecasts: {}, clearNights: null });
		expect(built.trips).toEqual({ [ORIGIN.id]: { [place.id]: { car: trip(50) } } });
		expect(built.darkness[place.id]).toEqual(atlas(0.05));
		expect(built.horizons[place.id]).toEqual(flat());
		const empty = assembleWorld({ region: inventedRegion, destinations: [place], originId: ORIGIN.id, travel: null, darkness: null, horizon: null, forecasts: {}, clearNights: null });
		expect([empty.trips, empty.darkness, empty.horizons]).toEqual([{}, {}, {}]);
		expect(worldFor({ ...built, destinations: [place, invented('other-test-camp')] }, place.id).destinations).toEqual([place]);
	});
});

describe('words on screen', () => {
	const date = '2027-01-07';
	const places = [invented('quick-test-camp'), invented('far-test-camp', { name: 'Invented far-test-camp (test)', stay: { value: true, method: 'phoned', checkedOn: '2026-12-20' } }), invented('hidden-test-camp')];
	const base = world(places, [date], noon(date));
	base.trips[ORIGIN.id]!['quick-test-camp'] = { car: trip(30) };
	base.trips[ORIGIN.id]!['far-test-camp'] = { car: trip(200) };
	base.trips[ORIGIN.id]!['hidden-test-camp'] = { car: trip(400) };
	const result = plan(request(date, date, { maxMinutes: 360 }), base) as Extract<Plan, { ok: true }>;
	const outside = (html: string) => html.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, ' ').toLowerCase();

	test('the plan used here has suggestions, reasons to leave places out, and details', () => {
		expect(result.ok).toBe(true);
		expect(result.recommendations.map(({ category }) => category)).toEqual(['quick-escape', 'destination-experience']);
		expect(result.whyNot.length).toBeGreaterThan(0);
	});

	test('no technical term appears outside "Details" in the list of suggestions', () => {
		const { body } = render(PlanResults, { props: { plan: result, linkTo: (id: string) => `/discover/${id}`, longest: 360, chosen: null, onchoose: () => {} } });
		const shown = outside(body);
		for (const word of TECHNICAL) expect(shown, word).not.toContain(word);
		expect(body).toMatch(/<details[\s\S]*mag\/arcsec/); // the details are still there, behind "Details"
		expect(shown).toContain('quick escape');
		expect(body).toContain('Why not other places? (1)');
	});

	test('no technical term appears outside "Details" in a trip plan', () => {
		for (const recommendation of result.recommendations) {
			const { body } = render(TripPlan, { props: { recommendation, mode: 'car', onApple: true, horizonNotice: 'produced using Copernicus WorldDEM-30' } });
			const shown = outside(body);
			for (const word of TECHNICAL) expect(shown, word).not.toContain(word);
			expect(shown).toContain('check live traffic in google maps');
			expect(shown).toContain('directions in apple maps');
			expect(shown).toContain('copernicus'); // the notice, wherever a horizon is used
		}
	});

	test("the screens' own words are plain too", () => {
		const sources = ['PlanScreen', 'OriginPicker', 'YourTrip', 'PlanMap', 'OpenCard', 'StarMeter', 'BigAnswer', 'PlaceCard', 'PlaceSearch', 'SaveButton', 'ExploreMap'].map((name) => readFileSync(new URL(`../src/lib/ui/${name}.svelte`, import.meta.url), 'utf8'));
		const markup = sources.map((text) => text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')).join(' ').toLowerCase();
		const plain = [...Object.values(words.whenWords), ...Object.values(words.goalWords), ...Object.values(words.overnightWords), ...Object.values(words.priorityWords), ...Object.values(words.categoryAbout), words.START_KM_NOTE];
		for (const word of TECHNICAL) {
			expect(markup, word).not.toContain(word);
			for (const line of plain) expect(line.toLowerCase(), word).not.toContain(word);
		}
	});

	test('a missing forecast is explained, by its cause', () => {
		expect(words.missingWeather({})).toBeNull();
		expect(words.missingWeather({ a: 'offline' })).toBe('You are offline, so one place has no forecast. Their weather counts as not known yet.');
		expect(words.missingWeather({ a: 'limit-reached', b: 'unavailable' })).toMatch(/^Cosmos has used up today's free weather requests, so 2 places have no forecast/);
		expect(words.missingWeather({ a: 'unavailable' })).toMatch(/^The weather service did not answer/);
	});

	test('the big answer names the night in a word, and the darkest sky never beyond a trip that needs a stay', () => {
		expect(words.nightWord('2027-01-08', '2027-01-08')).toBe('Tonight');
		expect(words.nightWord('2027-01-09', '2027-01-08')).toBe('Tomorrow');
		expect(words.nightWord('2027-01-10', '2027-01-08')).toBe('Sunday');
		expect(words.darkestWithin(90, 180, 'Around Chamapur')).toBe('The darkest sky within 1 hour 30 minutes: Around Chamapur.');
		expect(words.darkestWithin(360, 180, 'Around Sullali')).toBe('The darkest sky within 3 hours: Around Sullali.');
	});

	test('the star meter shows the low end lit and the high end outlined, and no stars when darkness is unknown', () => {
		const lit = (body: string) => (body.match(/class="lit/g) ?? []).length;
		const maybe = (body: string) => (body.match(/class="maybe/g) ?? []).length;
		const wide = render(StarMeter, { props: { range: [0.62, 0.88], known: true } }).body;
		expect([lit(wide), maybe(wide)]).toEqual([6, 3]);
		expect(wide).toContain('About 6 to 9 in 10 of the stars a truly dark sky shows');
		const exact = render(StarMeter, { props: { range: [0.7, 0.7], known: true } }).body;
		expect(exact).toContain('About 7 in 10 of the stars');
		const unknown = render(StarMeter, { props: { range: [0, 1], known: false } }).body;
		expect([lit(unknown), maybe(unknown)]).toEqual([0, 0]);
		expect(unknown).toContain('not known');
	});

	test('a dark area says nobody has checked it and names restricted land in full, folding only the rest', () => {
		const caution = 'The map marks Invented Sanctuary, a wildlife sanctuary, about 2 km away: do not go into it at night unless you have booked an official stay';
		const item = {
			destinationId: 'area-1255-7725',
			kind: 'area' as const,
			name: 'Around Dark Village',
			category: 'worth-the-drive' as const,
			night: '2027-01-08',
			window: { from: new Date('2027-01-08T14:00:00Z'), until: new Date('2027-01-08T23:00:00Z') },
			score: { low: 0.6, high: 0.8 },
			factors: [{ name: 'darkness' as const, range: [0.7, 0.8] as [number, number], known: 'modelled' as const, source: '', sentence: '', details: [] }],
			reasons: ['The darkest area within 3 hours'],
			limitations: [phrases.areaUnchecked, caution, 'Hills could block part of the view: it depends where you stop', phrases.brighter],
			itinerary: []
		};
		const { body } = render(OpenCard, {
			props: { id: item.destinationId, kind: 'area', name: item.name, label: 'C', item, cautions: [caution], reasons: [], chosen: false, onchoose: () => {}, mode: 'car', onApple: false }
		});
		const before = body.slice(0, body.indexOf('more things to know'));
		expect(before).toContain(`class="trust">${phrases.areaUnchecked}`);
		expect(before).toContain(caution);
		expect(before).not.toContain('Hills could block');
		expect(body).toContain('2 more things to know');
		const card = body.slice(0, body.indexOf('class="plan ')); // the full plan below repeats everything, as it should
		expect(card.split(phrases.areaUnchecked)).toHaveLength(2); // said once on the card, at the top
	});

	test('dates read as people say them', () => {
		expect(words.nightsLine({ from: '2027-01-08', to: '2027-01-08' })).toBe('Fri, 8 January');
		expect(words.nightsLine({ from: '2027-01-08', to: '2027-01-09' })).toBe('Fri, 8 January and Sat, 9 January');
		expect(words.nightsLine({ from: '2027-01-04', to: '2027-01-10' })).toBe('Mon, 4 January to Sun, 10 January');
	});
});

describe('a town far from every region', () => {
	test('offers each region with starting neighbourhoods as its own link, never run together', () => {
		const { body } = render(PlaceList, { props: { places: [], home: null, townName: 'Pune', now: MONDAY, onlook: () => {} } });
		const links = [...body.matchAll(/<li[^>]*><button[^>]*>(Plan a trip from [^<]+)<\/button><\/li>/g)].map((m) => m[1]);
		expect(links).toEqual(['Plan a trip from Hyderabad', 'Plan a trip from Bengaluru']);
		expect(body).toContain('No checked places near Pune yet');
	});
});

describe('regions in the app', () => {
	test('every region has everything the Plan screen needs, and its overlay is in the app', async () => {
		expect(regions.filter((r) => regionFiles(r.id)).map(({ id }) => id)).toEqual(['hyderabad', 'bengaluru']);
		for (const region of regions) {
			const found = regionFiles(region.id)!;
			expect(found.overlayUrl).toMatch(new RegExp(`${region.id}/darkness\\.pmtiles`));
			expect(region.mapBox, region.id).toEqual((await found.darkness()).overlay.bounds);
			for (const group of new Set(region.origins.map((origin) => origin.group))) {
				const ids = region.origins.filter((origin) => origin.group === group).map(({ id }) => id);
				const file = await found.travel(group);
				expect(travelProblems(file, ids), `${region.id} ${group}`).toEqual([]);
				expect(Object.keys(file.reach).toSorted()).toEqual(ids.toSorted());
			}
		}
		const region: Region = bengaluru;
		expect(region.mapBox).toEqual((bengaluruDarkness as { overlay: { bounds: unknown } }).overlay.bounds);
	});
});
