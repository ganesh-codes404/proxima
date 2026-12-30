import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { destinations } from '#content/destinations/index.ts';
import clearNightsFile from '#content/clear-nights.json' with { type: 'json' };
import placeIndexFile from '#content/states/places/index.json' with { type: 'json' };
import outlineFile from '#content/states/outline.json' with { type: 'json' };
import spotsFile from '#content/states/spots.json' with { type: 'json' };
import terrainIndexFile from '#content/states/terrain/index.json' with { type: 'json' };
import type { ClearNights } from '#lib/coming-up/clear-nights.ts';
import type { HourWeather } from '#lib/core/contracts.ts';
import { hiddenPlaces, isPlaceRows, placeLeaksIn, SAME_PLACE_KM } from '#lib/destinations/leaks.ts';
import { kmBetween } from '#lib/core/location.ts';
import type { DarknessAt } from '#lib/map/darkness.ts';
import { unpackHorizon, type Outline, type TerrainIndex } from '#lib/spot/files.ts';
import { aboveGround, heightAt, roughHorizon, squaresWithin, SETTING } from '#lib/spot/horizon.ts';
import { momentsWithin, nightReport, stayWindow, type SpotNight } from '#lib/spot/report.ts';
import { coordinatesIn, fileOf, filesOf, filingOf, findPlaces, fold, skeleton, type PlaceEntry, type PlaceIndex } from '#lib/spot/search.ts';
import { spotLevel, spotsNear, spotWhy, type BestSpot, type SpotsFile } from '#lib/spot/spots.ts';
import { cautionsAt, cautionText, covers, kmToEdge, squareOf, stateAt } from '#lib/spot/where.ts';

// The Planner's spot anywhere in the six states (December 2026: "the app judges, with a huge asterisk").

const STATES = new URL('../src/content/states/', import.meta.url);
const index = placeIndexFile as unknown as PlaceIndex;
const filing = filingOf(index);
const load = async (file: string): Promise<PlaceEntry[]> => JSON.parse(readFileSync(new URL(`places/${file}.json`, STATES), 'utf8'));
const KALAWARA = { lat: 13.4173, lon: 77.6827 };
const clearNights = clearNightsFile as unknown as ClearNights;
const atlas: DarknessAt = { brightness: 0.2048, timesNatural: 1.18, band: 3, change: null };

describe('finding a place by name', () => {
	test('files every place where the pipeline filed it, so a search opens the right file', () => {
		for (const file of ['sk', 'kl', 'nd', 'kd', 'u0c95']) {
			for (const [name, others] of JSON.parse(readFileSync(new URL(`places/${file}.json`, STATES), 'utf8')) as PlaceEntry[]) {
				expect(filesOf([name, ...others.split('|').filter(Boolean)], filing), name).toContain(file);
			}
		}
	});

	test('folds spellings of one name together', () => {
		expect(fold('Kalawara Bétta')).toBe('kalawarabetta');
		expect(fileOf('Skandagiri', filing)).toBe(fileOf('Scandagiri', filing));
		expect(fileOf('Bengaluru', filing)).toBe(fileOf('Bangalore', filing));
		expect(skeleton('Skandhagiri', filing)).toBe(skeleton('Scandagiri', filing));
	});

	test('finds a hill by its other name and by rough spellings, before a neighbourhood of the same name', async () => {
		for (const typed of ['skandagiri', 'Scandagiri', 'skandgiri', 'Skandagiri hills']) {
			const [first, second] = await findPlaces(typed, index, load);
			expect(first, typed).toMatchObject({ name: 'Kalawara Betta', alsoCalled: 'Skandagiri', kind: 'peak', heightM: 1450, state: 'Karnataka' });
			expect(second?.kind, typed).toBe('neighbourhood');
		}
	});

	test('finds places across all six states, and districts by either of their names', async () => {
		const first = async (typed: string) => (await findPlaces(typed, index, load))[0];
		expect(await first('Kalsubai')).toMatchObject({ kind: 'peak', state: 'Maharashtra' });
		expect(await first('Kodachadri')).toMatchObject({ kind: 'peak', state: 'Karnataka' });
		expect(await first('Horsley Hills')).toMatchObject({ state: 'Andhra Pradesh' });
		expect(await first('Yercaud')).toMatchObject({ state: 'Tamil Nadu' });
		expect(await first('Ponmudi')).toMatchObject({ state: 'Kerala' });
		expect(await first('Coorg')).toMatchObject({ kind: 'district', state: 'Karnataka' });
		expect(await first('Kodagu')).toMatchObject({ kind: 'district', name: 'Coorg' });
	});

	const research = new URL('../research/generated/', import.meta.url);
	const leads = readdirSync(research, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/leads.json`, research)))
		.flatMap((entry) => JSON.parse(readFileSync(new URL(`${entry.name}/leads.json`, research), 'utf8')).leads);
	const hidden = hiddenPlaces(destinations, leads);

	test('never holds an unpublished destination or a lead where it lies, and suggests none by name (decision D7)', () => {
		for (const name of readdirSync(new URL('places/', STATES))) {
			const rows = JSON.parse(readFileSync(new URL(`places/${name}`, STATES), 'utf8'));
			if (name !== 'index.json') expect(isPlaceRows(rows), name).toBe(true);
			if (isPlaceRows(rows)) expect(placeLeaksIn(name, rows, hidden)).toEqual([]);
		}
		const spots = JSON.stringify(spotsFile);
		for (const word of hidden.flatMap(({ id, name }) => [id, name])) expect(spots.includes(word), word).toBe(false);
	});

	test('finds a place that only shares a hidden name, never the hidden place itself', async () => {
		let elsewhere = 0;
		for (const h of hidden) {
			for (const place of await findPlaces(h.name, index, load, 20)) {
				if (!place.name.includes(h.name) && !(place.alsoCalled ?? '').includes(h.name)) continue;
				expect(h.at && kmBetween(place.at, h.at), `${h.name} at ${place.at.lat}, ${place.at.lon}`).toBeGreaterThan(SAME_PLACE_KM);
				elsewhere++;
			}
		}
		expect(elsewhere).toBeGreaterThan(0);
	});

	test('reads coordinates and map links, and nothing else', () => {
		expect(coordinatesIn('13.4173, 77.6827')).toEqual(KALAWARA);
		expect(coordinatesIn('13.4173 N 77.6827 E')).toEqual(KALAWARA);
		expect(coordinatesIn(`13°25'02"N 77°40'58"E`)).toEqual({ lat: 13 + 25 / 60 + 2 / 3600, lon: 77 + 40 / 60 + 58 / 3600 });
		expect(coordinatesIn('https://www.google.com/maps/place/X/@13.4172558,77.6826686,15z')).toEqual({ lat: 13.4172558, lon: 77.6826686 });
		expect(coordinatesIn('https://maps.google.com/?q=13.41,77.68')).toEqual({ lat: 13.41, lon: 77.68 });
		for (const text of ['Skandagiri', '17 78', 'hello 12', '95.1, 77.2']) expect(coordinatesIn(text), text).toBeNull();
	});
});

describe('where a spot is', () => {
	const square = { type: 'Polygon' as const, coordinates: [[[77, 13], [78, 13], [78, 14], [77, 14], [77, 13]]] };

	test('tells inside from outside, and how far the edge is', () => {
		expect(covers(square, { lat: 13.5, lon: 77.5 })).toBe(true);
		expect(covers(square, { lat: 14.5, lon: 77.5 })).toBe(false);
		expect(kmToEdge(square, { lat: 13.5, lon: 77.99 })).toBeCloseTo(0.01 * 111.2 * Math.cos((13.5 * Math.PI) / 180), 1);
		expect(squareOf({ lat: 13.42, lon: 77.68 })).toBe('13_77');
	});

	test('names the state for cities in each of the six, and none outside them', () => {
		const outline = outlineFile as unknown as Outline;
		expect(stateAt(outline, { lat: 17.39, lon: 78.49 })).toBe('Telangana');
		expect(stateAt(outline, { lat: 16.51, lon: 80.64 })).toBe('Andhra Pradesh');
		expect(stateAt(outline, { lat: 12.97, lon: 77.59 })).toBe('Karnataka');
		expect(stateAt(outline, { lat: 13.08, lon: 80.27 })).toBe('Tamil Nadu');
		expect(stateAt(outline, { lat: 19.08, lon: 72.88 })).toBe('Maharashtra');
		expect(stateAt(outline, { lat: 21.15, lon: 79.09 })).toBe('Maharashtra'); // Nagpur, whose district border the map cuts
		expect(stateAt(outline, { lat: 9.93, lon: 76.27 })).toBe('Kerala');
		expect(stateAt(outline, { lat: 28.61, lon: 77.21 })).toBeNull();
		expect(stateAt(outline, { lat: 22.8, lon: 69.0 })).toBeNull(); // the sea off Kutch, inside the extract's own border
		expect(stateAt(outline, { lat: 9.1747, lon: 79.4183 })).toBe('Tamil Nadu'); // Dhanushkodi's tip, on a coast simplified away
	});

	test('warns about restricted land at or near the spot, in plain words, and not about land that does not restrict', () => {
		const area = (kind: string, restricts = true) => ({ kind, name: 'Some Forest', osm: 'way/1', restricts, shape: square });
		const inside = cautionsAt([area('reserved or state forest'), area('biodiversity heritage site', false)], { lat: 13.5, lon: 77.5 });
		expect(inside).toEqual([{ kind: 'reserved or state forest', name: 'Some Forest', km: 0, inside: true }]);
		expect(cautionText(inside[0]!)).toBe('The map puts this spot inside Some Forest, a reserved or state forest. Do not go in at night without the permit or booked stay its managers require.');
		const near = cautionsAt([area('military land')], { lat: 13.5, lon: 78.01 });
		expect(cautionText(near[0]!)).toMatch(/^The map marks military land, Some Forest, about 1 km away\. Never go onto it\.$/);
		expect(cautionsAt([area('wildlife sanctuary')], { lat: 13.5, lon: 78.2 })).toEqual([]);
	});
});

describe('the land around a spot, on the phone', () => {
	const flat = (value = 0): TerrainIndex => ({ ...(terrainIndexFile as unknown as TerrainIndex), tiles: ['13_77'], sea: [] , cells: 240, pool: 15, offsetArcSeconds: 7, metresPerStep: 12 });

	test('sees a hill in the direction it stands, raised by its height and lowered by the Earth’s curve', () => {
		const index = flat();
		const tile = new Uint8Array(240 * 240);
		// A ridge 600 m high along a whole row, about 5.5 km north of the spot.
		const at = { lat: 13.5, lon: 77.5 };
		const row = Math.floor((14 - (at.lat + 0.05)) / (15 / 3600));
		tile.fill(50, row * 240, row * 240 + 240);
		const horizon = roughHorizon(at, index, new Map([['13_77', tile]]), 0)!;
		const north = horizon.degrees[0]!;
		const expected = (Math.atan2(600 - SETTING.eyeM - 5560 ** 2 / (2 * (6_371_000 / 0.87)), 5560) * 180) / Math.PI;
		expect(north).toBeGreaterThan(expected - 0.4);
		expect(north).toBeLessThan(expected + 0.4);
		expect(horizon.degrees[180]!).toBeLessThan(0.1); // nothing to the south
		expect(horizon.highest.toward).toBeLessThan(60);
		expect(horizon.rough).toBe(true);
	});

	test('reads a height from its cell, and tells how high a spot stands above the land around it', () => {
		const index = flat();
		const tile = new Uint8Array(240 * 240).fill(25); // 300 m everywhere
		expect(heightAt(index, tile, { lat: 13.5, lon: 77.5 })).toBe(300);
		expect(aboveGround({ lat: 13.5, lon: 77.5 }, index, new Map([['13_77', tile]]), 800)).toBe(500);
		expect(squaresWithin({ lat: 13.5, lon: 77.5 }, 200)).toContain('15_79');
	});

	test('unpacks the pipeline’s exact horizons: quarter degrees in signed bytes', () => {
		const bytes = Array.from({ length: 360 }, (_, i) => (i === 90 ? 20 : i === 270 ? -3 : 0));
		const packed = btoa(String.fromCharCode(...bytes.map((b) => b & 0xff)));
		const horizon = unpackHorizon([1444, packed, 3.2, 200]);
		expect(horizon.degrees[90]).toBe(5);
		expect(horizon.degrees[270]).toBe(-0.75);
		expect(horizon.highest).toEqual({ degrees: 5, toward: 90, km: 3.2 });
		expect(horizon.rough).toBe(false);
	});
});

describe('a night at a spot', () => {
	const base = (over: Partial<SpotNight> = {}): SpotNight => ({
		at: KALAWARA,
		date: '2027-01-02',
		now: new Date('2026-12-30T06:00:00Z'),
		darkness: atlas,
		horizon: null,
		forecast: null,
		clearNights,
		aboveGround: 500,
		...over
	});

	test('runs from sunset to sunrise in order, and gives the best hours inside the dark ones', () => {
		const report = nightReport(base());
		const { sunset, civilDusk, nauticalDusk, darkFrom, darkUntil, nauticalDawn, civilDawn, sunrise } = report.times;
		const order = [sunset, civilDusk, nauticalDusk, darkFrom, darkUntil, nauticalDawn, civilDawn, sunrise].map((t) => t!.getTime());
		expect(order).toEqual(order.toSorted((a, b) => a - b));
		expect(report.best!.from.getTime()).toBeGreaterThanOrEqual(darkFrom!.getTime() - 10 * 60_000);
		expect(report.best!.until.getTime()).toBeLessThanOrEqual(darkUntil!.getTime());
		expect(report.moments.map((m) => m.time.getTime())).toEqual(report.moments.map((m) => m.time.getTime()).toSorted((a, b) => a - b));
	});

	test('says when it is too far ahead for a forecast, and judges from how often this time of year is clear', () => {
		const report = nightReport(base({ date: '2027-02-13', at: { lat: 19.6, lon: 73.71 } }));
		expect(report.basis).toBe('typical');
		expect(report.forecastFrom).toBe('2027-02-05');
		expect(report.verdict.line).toMatch(/^Too far ahead for a forecast\. At this time of year about \d+ in 10 nights here are clear\./);
		const missing = nightReport(base());
		expect(missing.forecastFrom).toBeNull();
		expect(missing.verdict.line).toMatch(/^No forecast could be loaded\./);
	});

	test('follows the forecast when it covers the night: clear hours are the best, cloudy ones never', () => {
		const hours: HourWeather[] = [];
		for (let t = Date.parse('2027-01-02T10:00:00Z'); t < Date.parse('2027-01-03T03:00:00Z'); t += 3_600_000) {
			const local = new Date(t + 5.5 * 3_600_000).getUTCHours();
			hours.push({ time: new Date(t).toISOString(), cloudPct: local >= 22 || local < 4 ? 95 : 5, rainChancePct: 0, haze: 0.2, pm25: null });
		}
		const report = nightReport(base({ forecast: { hours, asOf: '2027-01-02T00:00:00Z' } }));
		expect(report.basis).toBe('forecast');
		const late = (time: Date) => new Date(time.getTime() + 5.5 * 3_600_000).getUTCHours();
		expect(late(report.best!.until)).toBeLessThanOrEqual(22);
		expect(report.samples.filter((s) => s.cloudPct === 95).every((s) => s.time < report.best!.from || s.time >= report.best!.until)).toBe(true);
	});

	const forecastOf = (cloudAt: (localHour: number) => number) => {
		const hours: HourWeather[] = [];
		for (let t = Date.parse('2027-01-02T10:00:00Z'); t < Date.parse('2027-01-03T03:00:00Z'); t += 3_600_000) {
			const local = new Date(t + 5.5 * 3_600_000).getUTCHours();
			hours.push({ time: new Date(t).toISOString(), cloudPct: cloudAt(local), rainChancePct: 0, haze: 0.2, pm25: null });
		}
		return { hours, asOf: '2027-01-02T00:00:00Z' };
	};

	test('picks the long clear stretch over a few top minutes cut off by cloud', () => {
		// The Moon rises at 2:49 am. The clearest hour sits just before it, behind a cloudy spell; the evening is a shade hazier but long.
		const forecast = forecastOf((h) => (h === 2 ? 0 : h === 0 || h === 1 ? 45 : 6));
		const report = nightReport(base({ forecast }));
		const local = (time: Date) => new Date(time.getTime() + 5.5 * 3_600_000).getUTCHours();
		expect(local(report.best!.from)).toBe(19);
		expect(local(report.best!.until)).toBe(0);
		expect(report.noWindow).toBeNull();
		expect(report.verdict.answer).toBe('Worth it.');
	});

	test('a cloudy night has no best stretch, and blames the cloud, not the Moon', () => {
		const report = nightReport(base({ forecast: forecastOf(() => 95) }));
		expect(report.best).toBeNull();
		expect(report.noWindow).toBe('cloud');
		expect(report.verdict.line).not.toMatch(/Moon/);
	});

	test('on a night under way, never offers hours already past', () => {
		const now = new Date('2027-01-02T20:00:00Z'); // 1:30 am in India
		const report = nightReport(base({ now }));
		expect(report.best!.from.getTime()).toBeGreaterThanOrEqual(now.getTime() - 10 * 60_000);
		expect(stayWindow(report, { fromSunset: true, untilSunrise: false })!.from.getTime()).toBeGreaterThanOrEqual(now.getTime() - 10 * 60_000);
	});

	test('a night lit by the Moon nearly all through has no best stars, and says so', () => {
		const report = nightReport(base({ date: '2027-01-21' }));
		expect(report.best).toBeNull();
		expect(report.noWindow).toBe('moon');
		expect(report.verdict.answer).toBe('Moonlit.');
		expect(report.verdict.line).toMatch(/the Moon lights the sky for nearly all the dark hours/);
	});

	test('from sunset and until sunrise widen the night shown, to the Sun’s own times', () => {
		const report = nightReport(base());
		const dark = stayWindow(report, { fromSunset: false, untilSunrise: false })!;
		const full = stayWindow(report, { fromSunset: true, untilSunrise: true })!;
		expect(dark).toEqual({ from: report.times.darkFrom, until: report.times.darkUntil });
		expect(full).toEqual({ from: report.times.sunset, until: report.times.sunrise });
		const kinds = (stay: Parameters<typeof momentsWithin>[1]) => momentsWithin(report, stay).map((m) => m.kind);
		expect(kinds({ fromSunset: true, untilSunrise: true })).toEqual(expect.arrayContaining(['sunset', 'civil-dusk', 'dark', 'dawn', 'sunrise']));
		expect(kinds({ fromSunset: false, untilSunrise: false })).not.toContain('sunset');
	});

	test('counts the land: the Sun leaves a summit’s view later than flat ground’s sunset', () => {
		const horizon = { groundM: 1444, degrees: Array(360).fill(-0.75), highest: { degrees: -0.75, toward: 0, km: 1 }, lookedKm: 200, rough: false, ground: 'heights' as const };
		const report = nightReport(base({ horizon }));
		expect(report.sunset!.overLand!.getTime()).toBeGreaterThan(report.sunset!.time.getTime());
		expect(report.sunrise!.overLand!.getTime()).toBeLessThan(report.sunrise!.time.getTime());
		const walled = { ...horizon, degrees: Array(360).fill(8), highest: { degrees: 8, toward: 0, km: 1 } };
		expect(nightReport(base({ horizon: walled })).sunset!.overLand!.getTime()).toBeLessThan(report.sunset!.time.getTime());
	});

	test('the same spot, night and data always give the same report', () => {
		expect(JSON.stringify(nightReport(base()))).toBe(JSON.stringify(nightReport(base())));
	});
});

describe('the best spots', () => {
	const file = spotsFile as unknown as SpotsFile;

	test('are all said to be unchecked, and the method is published with them', () => {
		expect(file.notChecked).toMatch(/^Nobody has checked any of these places\./);
		expect(file.method).toMatch(/left out if inside restricted land/);
		expect(file.spots.length).toBeGreaterThan(30);
	});

	test('lie inside the six states and outside every restricted area the map marks', () => {
		const outline = outlineFile as unknown as Outline;
		for (const spot of file.spots) {
			const at = { lat: spot.lat, lon: spot.lon };
			expect(stateAt(outline, at), spot.name).not.toBeNull();
			const square = squareOf(at);
			const path = new URL(`restricted/${square}.json`, STATES);
			if (!existsSync(path)) continue;
			const areas = JSON.parse(readFileSync(path, 'utf8')).areas;
			expect(cautionsAt(areas, at).some((c) => c.inside), spot.name).toBe(false);
		}
	});

	test('nearby ones come nearest first, and their darkness is worded as for any place', () => {
		const near = spotsNear(file.spots, KALAWARA, 150, 4);
		expect(near.map((s) => s.km)).toEqual(near.map((s) => s.km).toSorted((a, b) => a - b));
		expect(near.length).toBeLessThanOrEqual(4);
		expect(spotLevel({ glow: 0.002, second: null })).toBe('excellent');
		expect(spotLevel({ glow: 20, second: null })).toBe('bright');
		// With two models, the words follow the brighter.
		expect(spotLevel({ glow: 0.05, second: 0.3 })).toBe('good');
		expect(file.spots.every((spot) => spot.second !== null && spot.second > 0)).toBe(true);
		// The growth since 2014 is in the glow already: words for it never change the level.
		expect(spotWhy({ ...file.spots[0]!, growth: 3 })).toContain('Town light here is about 3 times what it was in 2014, by satellite. That is counted.');
		expect(spotWhy({ ...file.spots[0]!, growth: 1.2 }).some((line) => line.includes('2014'))).toBe(false);
	});
});
