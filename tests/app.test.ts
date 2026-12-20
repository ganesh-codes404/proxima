import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { besideEarth, million, travelTime } from '#lib/closer/words.ts';
import { closerTo, worlds } from '#lib/closer/worlds.ts';
import { roundPoint } from '#lib/core/location.ts';
import { aimer } from '#lib/sky/aim.ts';
import { awayFrom } from '#lib/sky/projection.ts';
import { starPlacer } from '#lib/sky/stars.ts';
import { headline, headlineParts } from '#lib/tonight/words.ts';
import { createPhoneWeatherProvider } from '#lib/weather/on-phone.ts';
import saved from './fixtures/open-meteo.json' with { type: 'json' };

describe('holding the phone up to the sky', () => {
	const flat = (compass: number, alpha = 0) => ({ alpha, beta: 20, gamma: 0, compass });

	test('upright, it looks at the horizon ahead', () => {
		const seen = aimer()({ alpha: 0, beta: 90, gamma: 0 });
		expect(seen.altitude).toBeCloseTo(0, 5);
		expect(seen.azimuth % 360).toBeCloseTo(0, 5);
		expect(seen.foundNorth).toBe(false);
	});
	test('tipped back past upright, it looks up', () => {
		expect(aimer()({ alpha: 0, beta: 130, gamma: 0 }).altitude).toBeCloseTo(40, 5);
		expect(aimer()({ alpha: 0, beta: 180, gamma: 0 }).altitude).toBeCloseTo(90, 5);
	});
	test('turning left raises alpha and lowers the direction', () => {
		expect(aimer()({ alpha: 90, beta: 90, gamma: 0 }).azimuth).toBeCloseTo(270, 5); // west
	});
	test('it learns north from the compass while flat, and keeps it when held up', () => {
		const aim = aimer();
		// The phone's own zero happens to be 50° away from north: facing east, it reports alpha 320.
		expect(aim(flat(90, 320)).foundNorth).toBe(true);
		const up = aim({ alpha: 320, beta: 120, gamma: 0, compass: 275 }); // upright compasses flip, so this is ignored
		expect(up.azimuth).toBeCloseTo(90, 5);
		expect(up.altitude).toBeCloseTo(30, 5);
	});
	test('a compass that says it does not know is ignored', () => {
		expect(aimer()(flat(-1)).foundNorth).toBe(false);
	});
});

describe('weather inside the phone app', () => {
	const memory = () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem(key: string, value: string) {
				Object.assign(store, { [key]: value }); // browsers list saved items as keys
				kept.set(key, value);
			},
			removeItem: (key: string) => void kept.delete(key)
		};
		return { store: store as unknown as Storage, kept };
	};
	const { weather, air } = saved as unknown as { weather: unknown; air: unknown };
	const hyderabad = roundPoint({ lat: 17.38405, lon: 78.45636 });

	test('asks with a rounded place only, and asks once', async () => {
		const asked: string[] = [];
		const { store, kept } = memory();
		const provider = createPhoneWeatherProvider(store, async (url) => {
			asked.push(url);
			return Response.json(url.includes('air-quality') ? air : weather);
		});
		const first = await provider.forecast(hyderabad);
		expect(first.ok && first.data.length).toBeGreaterThan(24);
		expect((await provider.forecast(hyderabad)).ok).toBe(true);
		expect(asked).toHaveLength(2); // weather and air, once each
		for (const url of asked) expect(url).toMatch(/latitude=17\.4&longitude=78\.5&/);
		expect(JSON.parse(kept.get('weather calls')!).total).toBe(2);
	});
	test('a failure is a reason, not an error', async () => {
		const answer = await createPhoneWeatherProvider(memory().store, async () => Promise.reject(new Error('no signal'))).forecast(hyderabad);
		expect(answer.ok).toBe(false);
	});
	test('a full phone still gets a forecast', async () => {
		const full = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} } as unknown as Storage;
		const answer = await createPhoneWeatherProvider(full, async (url) => Response.json(url.includes('air-quality') ? air : weather)).forecast(hyderabad);
		expect(answer.ok).toBe(true);
	});
});

describe('up close', () => {
	test('light times read like a person would say them', () => {
		expect(travelTime(1.26)).toBe('1.3 seconds');
		expect(travelTime(39.48 * 60)).toBe('39 minutes');
		expect(travelTime(76.5 * 60)).toBe('1 hour 17 minutes');
		expect(travelTime(3600)).toBe('1 hour');
		expect(million(384_400)).toBe('3,84,400 km');
		expect(million(709_600_000)).toBe('710 million km');
	});
	test('sizes beside Earth are right', () => {
		const said = Object.fromEntries(worlds.map((world) => [world.id, besideEarth(world)]));
		expect(said).toEqual({
			moon: 'It is about a quarter as wide as Earth.',
			jupiter: '11 Earths would fit side by side across it.',
			saturn: '9 Earths would fit side by side across it.',
			mars: 'It is about half as wide as Earth.',
			venus: 'It is almost the same size as Earth.',
			mercury: 'It is about two fifths as wide as Earth.'
		});
	});
	test('suggestions lead to the right page', () => {
		expect(closerTo('Moon')).toBe('/closer/moon');
		expect(closerTo('orion')).toBe('/closer/orion-nebula');
		expect(closerTo('sirius')).toBeUndefined();
	});
});

test('meteors move straight away from their own point in the sky', () => {
	const from = { altitude: 40, azimuth: 30 };
	const up = awayFrom(from, 0, 20);
	expect([up.altitude, up.azimuth]).toEqual([expect.closeTo(60, 6), expect.closeTo(30, 6)]);
	const right = awayFrom({ altitude: 0, azimuth: 30 }, 90, 20);
	expect([right.altitude, right.azimuth]).toEqual([expect.closeTo(0, 6), expect.closeTo(50, 6)]);
});

test('the big star list is complete, sorted, and puts Sirius first in the right place', () => {
	const file = readFileSync(new URL('../src/content/art/stars.bin', import.meta.url));
	expect(file.length / 8).toBeGreaterThan(8500);
	let before = -Infinity;
	for (let i = 0; i < file.length; i += 8) {
		const magnitude = file.readInt16LE(i + 4) / 1000;
		expect(magnitude).toBeGreaterThanOrEqual(before);
		before = magnitude;
	}
	const [ra, dec] = [(file.readUInt16LE(0) / 65535) * 360, (file.readInt16LE(2) / 32767) * 90];
	const place = starPlacer({ lat: 17.4, lon: 78.5 }, new Date('2026-12-20T17:00Z'));
	expect(place(ra, dec).altitude).toBeCloseTo(place(101.2872, -16.7161).altitude, 1);
});

test('the headline splits without changing its words', () => {
	const night = { date: '2026-12-20', isTonight: true };
	const things = [{ name: 'The Moon' }, { name: 'Jupiter' }] as never;
	const outlook = { known: true, verdict: 'maybe', best: null, reasons: [], hazeKnown: true } as never;
	expect(headlineParts(outlook, things, night).join(' ')).toBe(headline(outlook, things, night));
	expect(headlineParts(outlook, [], night)).toEqual(['Maybe tonight.']);
});
