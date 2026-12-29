import { Body, Equator, AstroTime, Observer } from 'astronomy-engine';
import { describe, expect, test } from 'vitest';
import { sights } from '#content/sights.ts';
import towns from '#content/towns.json' with { type: 'json' };
import { angleTowards, project } from '#lib/sky/projection.ts';
import { night as nightAt, position } from '#lib/sky/engine.ts';
import { starPlacer } from '#lib/sky/stars.ts';
import { eveningOf, planetHours, starById, stars, whatToSee } from '#lib/tonight/looking.ts';
import { nearestTown, searchTowns, type Town } from '#lib/towns.ts';
import { ago, askFor, bestHours, betterNight, clock, compass, explain, forWhat, glance, headline, shortAnswer, whereabouts } from '#lib/tonight/words.ts';

const hyderabad = { lat: 17.38405, lon: 78.45636 };
const ist = (text: string) => new Date(`${text}:00+05:30`);

describe('stars', () => {
	test.each(['Saturn', 'Jupiter', 'Venus'] as const)('are placed the same way as %s, which is checked against NASA', (planet) => {
		for (const time of [ist('2026-12-19T20:00'), ist('2027-06-03T02:00')]) {
			const { ra, dec } = Equator(Body[planet], new AstroTime(time), new Observer(hyderabad.lat, hyderabad.lon, 0), false, true);
			const placed = starPlacer(hyderabad, time)(ra * 15, dec);
			const known = position(planet, hyderabad, time);
			expect(placed.altitude).toBeCloseTo(known.altitude, 2);
			expect(placed.azimuth).toBeCloseTo(known.azimuth, 1);
		}
	});
	test('the pole star stands as high as the latitude', () => {
		const polaris = starById.get(11767)!;
		for (let hour = 0; hour < 24; hour += 3) {
			const at = starPlacer(hyderabad, new Date(ist('2026-12-19T12:00').getTime() + hour * 3_600_000))(polaris.ra, polaris.dec);
			expect(Math.abs(at.altitude - hyderabad.lat)).toBeLessThan(0.8);
		}
	});
	test('every star used in a pattern is in the catalogue', () => {
		expect(stars.length).toBeGreaterThan(600);
		for (const { anchor, lines } of sights) for (const id of [anchor, ...lines.flat()]) expect(starById.has(id), `${id}`).toBe(true);
	});
	test('lines join neighbouring stars, so a wrong number would show', () => {
		for (const { id, lines } of sights) {
			for (const [a, b] of lines) {
				const [p, q] = [starById.get(a)!, starById.get(b)!];
				const r = Math.PI / 180;
				const gap = Math.acos(Math.sin(p.dec * r) * Math.sin(q.dec * r) + Math.cos(p.dec * r) * Math.cos(q.dec * r) * Math.cos((p.ra - q.ra) * r)) / r;
				expect(gap, `${id} ${a}-${b}`).toBeLessThan(id === 'summer-triangle' ? 40 : 20);
			}
		}
	});
});

describe('drawing the sky', () => {
	const view = { facing: 180, tilt: 35, scale: 300, x: 200, y: 300 };
	test('the centre, left, right and up are where a person would expect', () => {
		expect(project({ altitude: 35, azimuth: 180 }, view)).toEqual({ x: 200, y: 300 });
		expect(project({ altitude: 35, azimuth: 150 }, view)!.x).toBeLessThan(200); // facing south, east is on the left
		expect(project({ altitude: 35, azimuth: 210 }, view)!.x).toBeGreaterThan(200);
		expect(project({ altitude: 60, azimuth: 180 }, view)!.y).toBeLessThan(300);
		expect(project({ altitude: 0, azimuth: 0 }, view)).toBeNull();
	});
	test('the lit side of the Moon points at the Sun', () => {
		const moon = { altitude: 35, azimuth: 180 };
		expect(Math.abs(angleTowards(moon, { altitude: 35, azimuth: 250 }, view))).toBeLessThan(45); // Sun to the right
		expect(Math.abs(angleTowards(moon, { altitude: 35, azimuth: 110 }, view))).toBeGreaterThan(135); // to the left
		expect(angleTowards(moon, { altitude: -20, azimuth: 180 }, view)).toBeCloseTo(90, 0); // below
	});
});

describe('what to look for', () => {
	const night = nightAt(hyderabad, '2026-12-19');
	test('19 December 2026 in Hyderabad', () => {
		const hours = eveningOf(night, null, ist('2026-12-19T12:00'))!;
		const things = whatToSee(hyderabad, hours);
		expect(things.map((thing) => thing.id).slice(0, 2)).toEqual(['Moon', expect.stringMatching(/Saturn|Jupiter/)]);
	});
	test('always three to five things, all up at the time given, for every week of the year', () => {
		for (const at of [hyderabad, { lat: 8.5, lon: 77 }, { lat: 34.1, lon: 74.8 }]) {
			for (let week = 0; week < 52; week++) {
				const noon = new Date(ist('2027-01-01T12:00').getTime() + week * 7 * 86_400_000);
				const hours = eveningOf(nightAt(at, noon.toISOString().slice(0, 10)), null, noon)!;
				const things = whatToSee(at, hours);
				expect(things.length, `${at.lat} week ${week}`).toBeGreaterThanOrEqual(3);
				expect(things.length).toBeLessThanOrEqual(5);
				for (const thing of things) {
					expect(thing.altitude).toBeGreaterThan(8);
					expect(thing.time >= hours.from && thing.time <= hours.until).toBe(true);
				}
			}
		}
	});
	test('suggestions fit the hours the sky is clear', () => {
		const late = { from: ist('2026-12-20T00:30'), until: ist('2026-12-20T05:30') };
		expect(eveningOf(night, late, ist('2026-12-19T20:00'))).toEqual({ from: late.from, until: ist('2026-12-20T02:30') });
		const early = { from: ist('2026-12-19T18:30'), until: ist('2026-12-20T05:30') };
		expect(eveningOf(night, early, ist('2026-12-19T12:00'))).toEqual({ from: early.from, until: ist('2026-12-20T01:00') });
		expect(eveningOf(night, null, ist('2026-12-20T06:30'))).toBeNull();
	});
	test('a planet near the Sun is not listed as visible', () => {
		for (const planet of ['Venus', 'Mercury', 'Mars', 'Jupiter', 'Saturn'] as const) {
			const seen = planetHours(planet, hyderabad, night);
			if (!seen) continue;
			expect(position(planet, hyderabad, seen.from).altitude).toBeGreaterThanOrEqual(7);
			expect(position('Sun', hyderabad, seen.from).altitude).toBeLessThan(-5);
		}
	});
});

describe('words', () => {
	const thing = (name: string) => ({ id: name, name, what: '', find: '', time: new Date(), altitude: 30, azimuth: 180 });
	const tonight = { date: '2026-12-19', isTonight: true };
	const known = (verdict: 'worth-it' | 'maybe' | 'skip') => ({ known: true as const, verdict, best: null, reasons: [], hazeKnown: true });

	test('headlines', () => {
		const things = [thing('The Moon'), thing('Saturn'), thing('Orion, the hunter')];
		expect(headline(known('maybe'), things, tonight)).toBe('Maybe tonight, for the Moon and Saturn.');
		expect(headline(known('worth-it'), things.slice(2), { date: '2026-12-22', isTonight: false })).toBe('Worth it on Tuesday, for Orion.');
		expect(headline(known('skip'), things, tonight)).toBe('Skip tonight.');
		expect(headline({ known: false, reason: 'no-forecast' }, things, tonight)).toBe('No cloud forecast for tonight.');
	});
	test('the big answer is a word or two, brighter for a better night, and says what to go out for', () => {
		const things = [thing('The Moon'), thing('Saturn'), thing('Orion, the hunter')];
		expect(askFor(tonight)).toBe('Is tonight worth it?');
		expect(askFor({ date: '2026-12-22', isTonight: false })).toBe('Is Tuesday worth it?');
		expect(shortAnswer(known('worth-it'), tonight)).toEqual({ answer: 'Yes.', tone: 'yes' });
		expect(shortAnswer(known('maybe'), tonight)).toEqual({ answer: 'Maybe.', tone: 'maybe' });
		expect(shortAnswer(known('skip'), tonight)).toEqual({ answer: 'Not tonight.', tone: 'no' });
		expect(shortAnswer(known('skip'), { date: '2026-12-22', isTonight: false })).toEqual({ answer: 'Skip it.', tone: 'no' });
		expect(shortAnswer({ known: false, reason: 'no-forecast' }, tonight)).toEqual({ answer: 'Not sure.', tone: 'plain' });
		expect(shortAnswer({ known: false, reason: 'nearly-over' }, tonight)).toEqual({ answer: 'Too late.', tone: 'plain' });
		expect(forWhat(known('worth-it'), things)).toBe('Go out for the Moon and Saturn.');
		expect(forWhat(known('skip'), things)).toBeNull();
		expect(forWhat(known('maybe'), [])).toBeNull();
	});
	test('the glance band names cloud, Moon and air in a word each, with the numbers beside them', () => {
		expect(glance({ cloud: [1, 3], rain: 0, haze: 0.2, pm25: null }, 0.61)).toEqual([
			{ name: 'Clouds', word: 'Clear', detail: '1% to 3% of the sky' },
			{ name: 'Moon', word: 'Half', detail: '61% lit' },
			{ name: 'Air', word: 'Clean', detail: 'Clear air' }
		]);
		const poor = glance({ cloud: [40, 90], rain: 35, haze: null, pm25: null }, 0.02);
		expect(poor.map(({ word }) => word)).toEqual(['Cloudy', 'None', 'Not known']);
		expect(poor[0]!.detail).toBe('40% to 90% of the sky, rain up to 35%');
		expect(poor[2]!.detail).toBe('No haze forecast yet');
	});
	test('times, directions and heights', () => {
		expect(clock(ist('2026-12-19T19:05'))).toBe('7:05\u00a0pm');
		expect(clock(ist('2026-12-19T19:00'))).toBe('7\u00a0pm');
		expect(clock(ist('2026-12-19T10:00'))).toBe('10\u00a0am');
		expect([0, 44, 90, 181, 359].map(compass)).toEqual(['north', 'north-east', 'east', 'south', 'north']);
		expect(whereabouts({ altitude: 12, azimuth: 225 })).toBe('low in the south-west');
		expect(whereabouts({ altitude: 85, azimuth: 225 })).toBe('almost overhead');
	});
	test('best hours and forecast age', () => {
		const best = { from: ist('2026-12-19T22:33'), until: ist('2026-12-20T00:30') };
		expect(bestHours(best, ist('2026-12-19T22:33'))).toBe('Best from now until 12:30\u00a0am.');
		expect(bestHours(best, ist('2026-12-19T18:00'))).toBe('Best from 10:30\u00a0pm to 12:30\u00a0am.');
		expect(ago(ist('2026-12-19T18:00'), ist('2026-12-19T18:01'))).toBe('just now');
		expect(ago(ist('2026-12-19T18:00'), ist('2026-12-19T21:10'))).toBe('3 hours ago');
	});
	test('a night to skip points to the next good one', () => {
		const week = [
			{ date: '2026-12-19', isTonight: true, outlook: known('skip') },
			{ date: '2026-12-20', isTonight: false, outlook: known('maybe') },
			{ date: '2026-12-22', isTonight: false, outlook: known('worth-it') }
		];
		expect(betterNight(week, '2026-12-19')).toBe('Tuesday looks better.');
		expect(betterNight(week, '2026-12-22')).toBeNull();
	});
	test('reasons use the real numbers', () => {
		const seen = { cloud: [5, 20] as [number, number], rain: 0, haze: 0.2, pm25: 30 };
		const night = nightAt(hyderabad, '2026-12-19');
		expect(explain('clear', seen, night, null)).toBe('Little cloud is expected, 5% to 20% of the sky.');
		expect(explain('bright-moon', seen, night, null)).toContain(`${Math.round(night.moonLit * 100)}% lit`);
	});
});

describe('finding a town', () => {
	const all = (towns as [number, string, string, number, number, string?][]).map(
		([id, name, state, lat, lon, formerName]): Town => ({ id: String(id), name, state, at: { lat, lon }, formerName })
	);
	test.each([
		['hyder', 'Hyderabad'],
		['Bangalore', 'Bengaluru'],
		['  MYSORE ', 'Mysuru'],
		['trivandrum', 'Thiruvananthapuram']
	])('"%s" finds %s', (text, name) => expect(searchTowns(all, text)[0]!.name).toBe(name));
	test('nonsense finds nothing', () => {
		expect(searchTowns(all, 'zzzz')).toEqual([]);
		expect(searchTowns(all, ' ')).toEqual([]);
	});
	test('a position becomes a nearby town, and only in India', () => {
		expect(nearestTown(all, { lat: 17.973, lon: 79.601 })!.name).toBe('Warangal');
		expect(nearestTown(all, { lat: 51.5, lon: 0 })).toBeNull();
	});
});

test('every town is in India, with a name and state', () => {
	expect(towns.length).toBeGreaterThan(3000);
	expect(new Set(towns.map((town) => town[0])).size).toBe(towns.length);
	for (const [id, name, state, lat, lon] of towns as [number, string, string, number, number][]) {
		expect(id > 0 && !!name && !!state && lat > 6 && lat < 38 && lon > 68 && lon < 98, name).toBe(true);
	}
});
