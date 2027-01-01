import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import records from '#content/clear-odds.json' with { type: 'json' };
import { meteorShowers } from '#content/meteor-showers.ts';
import towns from '#content/towns.json' with { type: 'json' };
import { months, moonPhases, nextGood, nextMilkyWay, yearAhead, type Entry } from '#lib/coming-up/calendar.ts';
import { CLEAR_NIGHTS_SOURCE, clearPct, type ClearNights } from '#lib/coming-up/clear-nights.ts';
import { typicalClearPct } from '#lib/weather/odds.ts';
import { dayAndMonth, dayOnly, eventName, outOfTen, shortDay, sourceOf, whatToExpect, whenToLook } from '#lib/coming-up/words.ts';
import { indiaDate } from '#lib/core/night.ts';
import { topics } from '#lib/learn/topics.ts';
import { night, position } from '#lib/sky/engine.ts';
import { leftAwayFromPeak, leftByMoonlight } from '#lib/sky/events.ts';
import { rateEvent, type RatedEvent } from '#lib/verdict/event-rating.ts';

const hyderabad = { lat: 17.38405, lon: 78.45636 };
const leh = { lat: 34.16, lon: 77.58 };
const kanyakumari = { lat: 8.08, lon: 77.55 };
const ist = (text: string) => new Date(`${text}:00+05:30`);
const NOW = ist('2026-12-19T22:00');
const clear = records as unknown as ClearNights;
const year = yearAhead(hyderabad, NOW, clear);
const find = (entries: Entry[], id: string) => entries.find((entry) => entry.id.startsWith(id))!;

describe('the year ahead', () => {
	test('has every shower once and every eclipse, in order, for anywhere in India', () => {
		for (const at of [hyderabad, leh, kanyakumari]) {
			const entries = yearAhead(at, NOW, clear);
			const showers = entries.flatMap(({ event }) => (event.kind === 'meteor-shower' ? [event.showerId] : []));
			expect(showers.toSorted()).toEqual(meteorShowers.map(({ id }) => id).toSorted());
			expect(entries.filter(({ event }) => event.kind === 'lunar-eclipse')).toHaveLength(3);
			expect(entries.filter(({ event }) => event.kind === 'solar-eclipse')).toHaveLength(1);
			expect(entries.map(({ from }) => +from)).toEqual(entries.map(({ from }) => +from).toSorted((a, b) => a - b));
			expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length);
		}
	});
	test('every event has a source', () => {
		for (const { event } of year) expect(sourceOf(event).url).toMatch(/^https:\/\/(www\.imo\.net|eclipse\.gsfc\.nasa\.gov)\//);
	});
	test('an event stays until it is over, then goes', () => {
		const ursids = find(year, 'ursids');
		expect(find(yearAhead(hyderabad, new Date(+ursids.until - 60_000), clear), 'ursids')).toBeDefined();
		const after = yearAhead(hyderabad, new Date(+ursids.until + 60_000), clear);
		expect(after.some(({ id }) => id === ursids.id)).toBe(false);
	});
	test('viewing hours are dark, and the shower is above the horizon', () => {
		for (const { event, from, until } of year) {
			if (event.kind !== 'meteor-shower') continue;
			const { darkFrom, darkUntil } = night(hyderabad, event.bestNight);
			expect(+from).toBeGreaterThanOrEqual(+darkFrom!);
			expect(+until).toBeLessThanOrEqual(+darkUntil!);
			expect(event.radiantAltitude).toBeGreaterThan(0);
		}
	});
	test('a shower that never rises does not hang the calendar', () => {
		// The Ursids are below the horizon all night from far enough south.
		expect(yearAhead({ lat: -20, lon: 78 }, NOW, null).length).toBeGreaterThan(5);
	});
});

describe('moonlight', () => {
	test('marks down every moonlit shower', () => {
		for (let y = 2027; y < 2035; y++) {
			for (const { event, rating } of yearAhead(hyderabad, ist(`${y}-01-01T12:00`), null)) {
				if (event.kind === 'meteor-shower' && event.moonUp && event.moonLit >= 0.5) expect(rating, `${y} ${event.showerId}`).not.toBe('worth-it');
			}
		}
	});
	test('the 2027 Geminids are only a maybe under a full Moon, but worth it on a dark year', () => {
		expect(find(year, 'geminids').rating).toBe('maybe');
		const dark = yearAhead(hyderabad, ist('2028-06-01T12:00'), clear).concat(yearAhead(hyderabad, ist('2029-06-01T12:00'), clear));
		expect(dark.some((entry) => entry.id.startsWith('geminids') && entry.rating === 'worth-it')).toBe(true);
	});
	test('waits for the Moon to set when that gives more meteors', () => {
		const { event, from } = find(year, 'perseids');
		expect(event.kind === 'meteor-shower' && event.moonLit > 0.7 && !event.moonUp).toBe(true);
		expect(+from).toBeGreaterThanOrEqual(+night(hyderabad, '2027-08-12').moonset! - 600_000);
	});
	test('a full Moon hides most of a shower, and a set Moon hides none', () => {
		expect(leftByMoonlight(1, true)).toBeLessThan(0.2);
		expect(leftByMoonlight(1, false)).toBe(1);
		expect(leftByMoonlight(0.05, true)).toBeGreaterThan(0.95);
	});
});

test('a shower that peaks in daytime is rated on what is left by dark', () => {
	const peak = ist('2027-01-04T09:00');
	expect(leftAwayFromPeak(peak, peak, 1.8)).toBe(1);
	// Published slope: one degree, about a day, cuts the Quadrantids by 10^1.8, or 63 times.
	expect(leftAwayFromPeak(peak, new Date(+peak - 1.0146 * 86_400_000), 1.8)).toBeCloseTo(1 / 63.1, 3);
	const { event } = find(year, 'quadrantids');
	expect(event.kind === 'meteor-shower' && event.mostPerHour).toBeLessThan(30);
	expect(whatToExpect(find(year, 'quadrantids'), 'Hyderabad').join(' ')).toContain('only a few hours');
});

describe('ratings', () => {
	const eclipse = { kind: 'lunar-eclipse', begins: NOW, peak: NOW, ends: NOW, visible: true, seen: { from: NOW, until: NOW } } as const;
	const solar = { ...eclipse, kind: 'solar-eclipse', eyeSafety: true } as const;
	test.each<[string, RatedEvent, string]>([
		['a total lunar eclipse', { ...eclipse, type: 'total' }, 'worth-it'],
		['a faint lunar eclipse', { ...eclipse, type: 'penumbral' }, 'skip'],
		['a lunar eclipse below the horizon', { ...eclipse, type: 'total', visible: false, seen: null }, 'skip'],
		['a deep solar eclipse', { ...solar, coveredPct: 80 }, 'worth-it'],
		['a partial solar eclipse', { ...solar, coveredPct: 27 }, 'maybe'],
		['a tiny solar eclipse', { ...solar, coveredPct: 2 }, 'skip']
	])('%s', (_, event, rating) => expect(rateEvent(event, null)).toBe(rating));

	test('cloudy months drop a rating, and unknown skies change nothing', () => {
		const total = { ...eclipse, type: 'total' } as const;
		expect([null, 60, 30, 29, 10, 9].map((pct) => rateEvent(total, pct))).toEqual(['worth-it', 'worth-it', 'worth-it', 'maybe', 'maybe', 'skip']);
	});
	test('the headline event is never one to skip', () => {
		expect(nextGood(year)!.rating).not.toBe('skip');
		expect(nextGood([])).toBeNull();
	});
});

describe('eclipse times', () => {
	test('2 August 2027: the Sun and Moon touch at the start and end, and overlap between', () => {
		const { event } = find(year, 'solar-eclipse');
		if (event.kind !== 'solar-eclipse') throw new Error();
		const gap = (time: Date) => {
			const [sun, moon] = [position('Sun', hyderabad, time), position('Moon', hyderabad, time)];
			return Math.hypot(sun.altitude - moon.altitude, (sun.azimuth - moon.azimuth) * Math.cos((sun.altitude * Math.PI) / 180));
		};
		// Their radii are about 0.263 and 0.275 degrees.
		expect(gap(event.begins)).toBeCloseTo(0.538, 1);
		expect(gap(event.ends)).toBeCloseTo(0.538, 1);
		expect(gap(event.peak)).toBeLessThan(0.4);
		expect(event.seen).toEqual({ from: event.begins, until: event.ends });
	});
	test('a lunar eclipse at moonset is only shown while the Moon is up', () => {
		const { event } = find(year, 'lunar-eclipse-2027-02-21');
		if (event.kind !== 'lunar-eclipse') throw new Error();
		expect(+event.seen!.until).toBeLessThan(+event.ends);
		expect(position('Moon', hyderabad, event.seen!.until).altitude).toBeLessThan(1);
	});
});

describe('months', () => {
	const calendar = months(year, NOW);
	test('cover the year without gaps, and hold every event once', () => {
		expect(calendar[0]!.id).toBe('2026-12');
		expect(calendar.length).toBeGreaterThanOrEqual(12);
		expect(calendar.flatMap(({ entries }) => entries)).toEqual(year);
		expect(calendar.find(({ id }) => id === '2027-02')!.moons).toHaveLength(28);
		expect(calendar[0]!.moons.filter(({ over }) => over)).toHaveLength(18);
	});
	test('the drawn Moons agree with the phase dates', () => {
		for (const { moons, phases } of calendar) {
			for (const { phase, time } of phases) {
				const moon = moons.find(({ date }) => date === indiaDate(time))!;
				if (phase === 'full') expect(moon.lit).toBeGreaterThan(0.97);
				if (phase === 'new') expect(moon.lit).toBeLessThan(0.03);
				if (phase === 'first-quarter') expect(moon.growing).toBe(true);
				if (phase === 'last-quarter') expect(moon.growing).toBe(false);
			}
		}
	});
	test('work from any day of the year', () => {
		for (const now of ['2027-01-01T00:10', '2027-01-31T23:50', '2028-02-29T20:00', '2027-12-31T23:59']) {
			const result = months(yearAhead(hyderabad, ist(now), clear), ist(now));
			expect(result[0]!.id).toBe(now.slice(0, 7));
			expect(new Set(result.map(({ id }) => id)).size).toBe(result.length);
		}
	});
});

describe('words', () => {
	test('after midnight, the date is the one on the clock', () => {
		expect(whenToLook(find(year, 'quadrantids'))).toMatch(/^Early Monday,? 4 January, 4:15\sam to 5:15\sam$/);
		expect(dayOnly(find(year, 'quadrantids'))).toMatch(/^early on Monday,? 4 January$/);
		expect(whenToLook(find(year, 'geminids'))).toMatch(/^Tuesday,? 14 December, 10:45\spm to 5:15\sam$/);
	});
	test('never promises the advertised rate', () => {
		for (const entry of year) {
			if (entry.event.kind !== 'meteor-shower') continue;
			const text = whatToExpect(entry, 'Hyderabad').join(' ');
			const shower = meteorShowers.find(({ id }) => id === (entry.event.kind === 'meteor-shower' && entry.event.showerId))!;
			const said = Number(text.match(/about (\d+) meteors/)?.[1] ?? 0);
			expect(said, shower.name).toBeLessThan(shower.hourlyRate);
			expect(text).toMatch(/At most|Only a few/);
		}
	});
	test('names and shares', () => {
		expect(eventName(find(year, 'solar-eclipse').event)).toBe('Partial eclipse of the Sun');
		expect([3, 38, 74, 97].map(outOfTen)).toEqual(['fewer than 1 in 10', 'about 4 in 10', 'about 7 in 10', 'nearly all']);
	});
});

describe('the big answer on Coming up', () => {
	test("gives an event's date by the calendar in India, so an early-morning shower keeps its own day", () => {
		const from = new Date('2027-01-03T22:45:00Z'); // 4:15 am on 4 January in India
		expect(shortDay({ from })).toBe('4 Jan.');
		expect(dayAndMonth({ from })).toEqual({ day: 4, month: 'Jan' });
	});
});

describe('how often skies are clear', () => {
	test('every listed town has a full record, from 2017 to 2025 through the year', () => {
		for (const [, name, , lat, lon] of towns as [number, string, string, number, number][]) {
			const square = clear.data[`${Math.floor(lat)},${Math.floor(lon)}`];
			expect(square?.map((points) => points.length), name).toEqual([24, 24]);
			expect(square!.flat().every((pct) => pct >= 0 && pct <= 100)).toBe(true);
		}
		expect(CLEAR_NIGHTS_SOURCE.years).toBe('2017 to 2025');
	});
	test('uses the right date and time of night, in India', () => {
		// After midnight is still the night that began the evening before, and the hours before dawn have their own odds.
		expect(clearPct(clear, hyderabad, ist('2027-01-31T23:30'))).toBe(Math.round(typicalClearPct(clear, hyderabad, '2027-01-31', 'evening')!));
		expect(clearPct(clear, hyderabad, ist('2027-02-01T04:00'))).toBe(Math.round(typicalClearPct(clear, hyderabad, '2027-01-31', 'beforeDawn')!));
		expect(clearPct(clear, hyderabad, ist('2027-01-15T21:00'))).toBeGreaterThan(50); // the clear winter
		expect(clearPct(clear, hyderabad, ist('2027-07-15T21:00'))).toBeLessThan(10); // the monsoon
	});
	test('unknown places give null', () => expect(clearPct(clear, { lat: 0, lon: 0 }, NOW)).toBeNull());
});


test('the next Milky Way night is dark, Moonless and well up', () => {
	for (const at of [hyderabad, leh, kanyakumari]) {
		const found = nextMilkyWay(at, NOW)!;
		expect(+found.until - +found.from).toBeGreaterThanOrEqual(3_600_000);
		for (const time of [found.from, found.until]) {
			expect(position('Moon', at, time).altitude).toBeLessThan(0);
			expect(position('Sun', at, time).altitude).toBeLessThan(-17.9);
		}
	}
});

test('phases for the Learn page start from now', () => {
	expect(moonPhases(NOW, new Date(+NOW + 31 * 86_400_000)).length).toBeGreaterThanOrEqual(4);
});

test('every question has a page', () => {
	expect(topics).toHaveLength(5);
	for (const { slug } of topics) expect(existsSync(new URL(`../src/routes/learn/${slug}/+page.svelte`, import.meta.url)), slug).toBe(true);
});
