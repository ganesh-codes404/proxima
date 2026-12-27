import { describe, expect, test } from 'vitest';
import { cities } from '#content/cities.ts';
import { meteorShowers } from '#content/meteor-showers.ts';
import type { SkyEvent } from '#lib/core/contracts.ts';
import { bestNight, createSkyEngine, timeOf, whenEarthReaches } from '#lib/sky/events.ts';
import { position } from '#lib/sky/engine.ts';
import jpl from './fixtures/jpl.json' with { type: 'json' };
import { lunarEclipses, meteorPeaks2027, moonPhases2027 } from './fixtures/published-events.ts';

const engine = createSkyEngine({ meteorShowers: () => meteorShowers });
const hyderabad = cities[0]!.at;
const utc = (text: string) => new Date(text);
const minutesApart = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) / 60_000;

const events2027 = engine.events(utc('2027-01-01T00:00Z'), utc('2028-01-01T00:00Z'), hyderabad);
const ofKind = <K extends SkyEvent['kind']>(events: SkyEvent[], kind: K) =>
	events.filter((e): e is Extract<SkyEvent, { kind: K }> => e.kind === kind);

test('Moon phases match the US Naval Observatory', () => {
	const phases = ofKind(events2027, 'moon-phase');
	expect(phases.map((p) => p.phase)).toEqual(moonPhases2027.map(([phase]) => phase));
	phases.forEach((p, i) => expect(minutesApart(p.time, utc(moonPhases2027[i]![1]))).toBeLessThan(2));
});

describe('lunar eclipses', () => {
	const found = ofKind(engine.events(utc('2027-01-01T00:00Z'), utc('2029-01-01T00:00Z'), hyderabad), 'lunar-eclipse');

	test('match NASA', () => {
		expect(found.map((e) => e.type)).toEqual(lunarEclipses.map(([type]) => type));
		found.forEach((e, i) => expect(minutesApart(e.peak, utc(lunarEclipses[i]![1]))).toBeLessThan(3));
	});

	test('are only called visible when the Moon is up', () => {
		const daytimeInIndia = found.find((e) => e.peak.toISOString().startsWith('2027-08-17'))!;
		const eveningInIndia = found.find((e) => e.peak.toISOString().startsWith('2028-12-31'))!;
		expect(daytimeInIndia.visible).toBe(false);
		expect(eveningInIndia.visible).toBe(true);
	});
});

describe('solar eclipses', () => {
	/** How much of the Sun is covered, from JPL's Sun and Moon positions. Sizes are typical values. */
	function jplCoveredPct(place: string, time: string) {
		const [sun, moon] = ['Sun', 'Moon'].map(
			(body) => jpl.positions.find((p) => p.body === body && p.place === place && p.time === time)!
		) as [(typeof jpl.positions)[number], (typeof jpl.positions)[number]];
		const rad = Math.PI / 180;
		const d = Math.hypot(sun.altitude - moon.altitude, (sun.azimuth - moon.azimuth) * Math.cos(sun.altitude * rad));
		const [r, R] = [0.2627, 0.275];
		if (d >= r + R) return 0;
		const overlap =
			r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r)) +
			R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R)) -
			0.5 * Math.sqrt((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R));
		return (100 * overlap) / (Math.PI * r * r);
	}

	test('2 August 2027 is visible from Hyderabad, and the covered part agrees with JPL', () => {
		const found = ofKind(events2027, 'solar-eclipse');
		expect(found).toHaveLength(1);
		expect(found[0]!.visible).toBe(true);
		expect(found[0]!.peak.toISOString().slice(0, 16)).toBe('2027-08-02T11:17');
		expect(Math.abs(found[0]!.coveredPct - jplCoveredPct('Hyderabad', '2027-08-02T11:17Z'))).toBeLessThan(2);
	});

	test('always carry the eye-safety warning', () => {
		for (const city of cities) {
			const found = ofKind(engine.events(utc('2027-01-01T00:00Z'), utc('2040-01-01T00:00Z'), city.at), 'solar-eclipse');
			expect(found.length).toBeGreaterThan(2);
			expect(found.every((e) => e.eyeSafety === true)).toBe(true);
		}
	});
});

describe('meteor showers', () => {
	test.each(meteorPeaks2027)('%s peak within an hour of the published time', (_, longitude, published) => {
		const calculated = whenEarthReaches(longitude, new Date(utc(published).getTime() - 30 * 86_400_000));
		expect(minutesApart(calculated, utc(published))).toBeLessThan(60);
	});

	test('a peak a day away is found, not the one a year later', () => {
		for (const [, longitude, published] of meteorPeaks2027) {
			for (const hours of [1, 12, 30, 47, 200]) {
				const calculated = whenEarthReaches(longitude, new Date(utc(published).getTime() - hours * 3_600_000));
				expect(minutesApart(calculated, utc(published))).toBeLessThan(60);
			}
		}
	});

	test('every shower appears once a year, with no dates stored', () => {
		for (const year of [2027, 2028, 2035]) {
			const found = ofKind(engine.events(utc(`${year}-01-01T00:00Z`), utc(`${year + 1}-01-01T00:00Z`), hyderabad), 'meteor-shower');
			expect(found.map((e) => e.showerId).toSorted()).toEqual(meteorShowers.map((s) => s.id).toSorted());
		}
	});

	// The published time and position for this shower differ by about 6 hours, so only the night is checked.
	test('Eta Aquariids best night is within one night of the published peak', () => {
		const shower = meteorShowers.find((s) => s.id === 'eta-aquariids')!;
		const found = ofKind(events2027, 'meteor-shower').find((e) => e.showerId === shower.id)!;
		const published = bestNight(shower, utc('2027-05-06T09:00Z'), hyderabad).bestNight;
		const nights = Math.abs(Date.parse(found.bestNight) - Date.parse(published)) / 86_400_000;
		expect(nights).toBeLessThanOrEqual(1);
	});

	test('moonlight is reported honestly for 2027', () => {
		const moonLit = Object.fromEntries(ofKind(events2027, 'meteor-shower').map((e) => [e.showerId, e.moonLit]));
		expect(moonLit['geminids']).toBeGreaterThan(0.95);
		expect(moonLit['perseids']).toBeGreaterThan(0.7);
		expect(moonLit['eta-aquariids']).toBeLessThan(0.05);
	});

	test('the radiant is near its highest point at the best moment', () => {
		const geminids = ofKind(events2027, 'meteor-shower').find((e) => e.showerId === 'geminids')!;
		// From Hyderabad it passes almost overhead: 90 - |33 - 17.4| is about 74 degrees.
		expect(geminids.radiantAltitude).toBeGreaterThan(70);
		expect(geminids.radiantAltitude).toBeLessThan(76);
	});
});

test('events come in order and stay inside the requested dates', () => {
	const times = events2027.map((e) => timeOf(e).getTime());
	expect(times).toEqual(times.toSorted((a, b) => a - b));
	expect(times[0]).toBeGreaterThanOrEqual(Date.parse('2027-01-01T00:00Z'));
	expect(times.at(-1)).toBeLessThan(Date.parse('2028-01-01T00:00Z'));
});

test('a new Moon is barely lit and a full Moon almost fully lit', () => {
	for (const e of ofKind(events2027, 'moon-phase')) {
		const { lit } = position('Moon', hyderabad, e.time);
		if (e.phase === 'new') expect(lit).toBeLessThan(0.01);
		if (e.phase === 'full') expect(lit).toBeGreaterThan(0.99);
	}
});
