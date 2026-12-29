import { describe, expect, test } from 'vitest';
import type { HourWeather, PublishedDestination } from '#lib/core/contracts.ts';
import { rushAllowance } from '#lib/planner/access.ts';
import { plannableEvents } from '#lib/planner/events.ts';
import { plan } from '#lib/planner/plan.ts';
import { PLAN_RULES } from '#lib/planner/rules.ts';
import { categoryOf, weightsFor } from '#lib/planner/score.ts';
import type { Plan, PlanRequest, PlanWorld, Recommendation } from '#lib/planner/types.ts';
import { phrases, TECHNICAL, unknownFactor, whyNot } from '#lib/planner/words.ts';
import { atlas, flat, invented, ORIGIN, noon, region, request, trip, weather, world } from './fixtures/invented-world.ts';

// The planner against docs/PLANNING_ENGINE.md, section 14. Every destination here is invented, and named so.

const NEW_MOON = '2027-01-07'; // a Thursday. The Moon sets before dark and rises after dawn
const FULL_MOON = '2027-01-22'; // up all night
const checked = { method: 'phoned', checkedOn: '2026-12-20' } as const;
const unknown = { value: null } as const;
const MINUTE = 60_000;

const ok = (result: Plan) => {
	if (!result.ok) throw new Error(`The plan was refused: ${result.problems.join(' ')}`);
	return result;
};
const india = (time: Date) => new Date(time.getTime() + 5.5 * 3_600_000).toISOString().slice(11, 16);
const factor = (recommendation: Recommendation, name: string) => recommendation.factors.find((f) => f.name === name)!;
/** One night, one invented place, all else as the fixture has it. */
const single = (place: PublishedDestination, date: string, change: Partial<PlanWorld> = {}, ask: Partial<PlanRequest> = {}) =>
	plan(request(date, date, ask), { ...world([place], [date], noon(date)), ...change });

describe('scenarios', () => {
	test('a new Moon beats a full Moon, and the full Moon is named as a limitation', () => {
		const place = invented('moon-test-camp');
		const dark = ok(single(place, NEW_MOON)).recommendations[0]!;
		const bright = ok(single(place, FULL_MOON)).recommendations[0]!;
		expect(factor(bright, 'darkness').range[1]).toBeLessThan(factor(dark, 'darkness').range[0]);
		expect(bright.score.high).toBeLessThan(dark.score.low);
		expect(bright.limitations).toContain(phrases.moonlight);
		expect(dark.limitations).not.toContain(phrases.moonlight);
		expect(dark.reasons).toContain('Excellent darkness');
		expect(bright.reasons).not.toContain('Excellent darkness');

		const both = { ...world([place], [NEW_MOON, FULL_MOON], noon(NEW_MOON)) };
		const best = ok(plan(request(NEW_MOON, FULL_MOON), both)).recommendations;
		expect(best.map(({ night }) => night)).toEqual([NEW_MOON]);
	});

	test('for the Moon and planets, a full Moon is not held against a place', () => {
		const place = invented('moon-planets-test-camp');
		const ask = { goal: 'moon-and-planets' } as const;
		const dark = ok(single(place, NEW_MOON, {}, ask)).recommendations[0]!;
		const bright = ok(single(place, FULL_MOON, {}, ask)).recommendations[0]!;
		factor(bright, 'darkness').range.forEach((end, i) => expect(end).toBeCloseTo(factor(dark, 'darkness').range[i]!, 10));
		expect(bright.limitations).not.toContain(phrases.moonlight);
	});

	test('a cloudy weekend leaves only the clear Friday', () => {
		const place = invented('weekend-test-camp');
		const [friday, saturday, sunday] = ['2027-01-08', '2027-01-09', '2027-01-10'];
		const cloudy = (date: string) => weather(date, () => ({ cloudPct: 90 }));
		const base = world([place], [], noon(friday));
		const forecasts = { [place.id]: { fetchedAt: noon(friday), hours: [...weather(friday), ...cloudy(saturday), ...cloudy(sunday)] } };
		const result = ok(plan(request(friday, sunday), { ...base, forecasts }));
		expect(result.recommendations.map(({ night }) => night)).toEqual([friday]);

		const weekendOnly = ok(plan(request(saturday, sunday, { now: noon(friday) }), { ...base, forecasts }));
		expect(weekendOnly.recommendations).toEqual([]);
		expect(weekendOnly.whyNot).toEqual([
			{ destinationId: place.id, name: place.name, night: saturday, reason: 'Cloudy all night' },
			{ destinationId: place.id, name: place.name, night: sunday, reason: 'Cloudy all night' }
		]);
	});

	test('a camp that closes at 10 pm is planned to end by then, and one that closes before dark is left out', () => {
		const tenPm = invented('ten-pm-test-camp', { hours: { value: { from: '06:00', until: '22:00' }, ...checked } });
		const [recommendation] = ok(single(tenPm, NEW_MOON)).recommendations;
		expect(india(recommendation!.window.until)).toBe('22:00');
		const back = recommendation!.itinerary.find(({ kind }) => kind === 'head-back')!;
		expect(back.time!.getTime()).toBeLessThanOrEqual(recommendation!.window.until.getTime());

		const sevenPm = invented('seven-pm-test-camp', { hours: { value: { from: '06:00', until: '19:00' }, ...checked } });
		const result = ok(single(sevenPm, NEW_MOON));
		expect(result.recommendations).toEqual([]);
		expect(result.whyNot).toEqual([{ destinationId: sevenPm.id, name: sevenPm.name, night: NEW_MOON, reason: whyNot.hoursLeaveNone }]);
	});

	test('a road closed at night rules out a return trip, but not an overnight stay', () => {
		const closures = [{ road: 'Invented Forest Road', from: '21:00', until: '06:00' }];
		const trips = (id: string) => ({ [ORIGIN.id]: { [id]: { car: trip(60, { closures }) } } });

		const dayTrip = invented('closed-road-test-camp');
		const result = ok(single(dayTrip, NEW_MOON, { trips: trips(dayTrip.id) }));
		expect(result.recommendations).toEqual([]);
		expect(result.whyNot[0]!.reason).toMatch(/^The route uses Invented Forest Road, closed from 9\u00a0pm to 6\u00a0am/);

		const stay = invented('closed-road-stay-test-camp', { nightAccess: { value: 'stay-required', ...checked }, stay: { value: true, ...checked } });
		const [staying] = ok(single(stay, NEW_MOON, { trips: trips(stay.id) })).recommendations;
		expect(staying!.itinerary.map(({ kind }) => kind)).toContain('stay');
		const leave = staying!.itinerary.find(({ kind }) => kind === 'leave')!.time!;
		expect(india(leave) < '21:00').toBe(true);
	});

	test('a road closed from 11 pm leaves a window that gets people home before it closes', () => {
		const closures = [{ road: 'Invented Ghat Road', from: '23:00', until: '05:00' }];
		const place = invented('late-closure-test-camp');
		const [recommendation] = ok(single(place, NEW_MOON, { trips: { [ORIGIN.id]: { [place.id]: { car: trip(60, { closures }) } } } })).recommendations;
		const home = recommendation!.window.until.getTime() + 60 * MINUTE;
		expect(india(new Date(home)) <= '23:00').toBe(true);
		expect(recommendation!.limitations.some((line) => line.startsWith('The route uses Invented Ghat Road'))).toBe(true);
	});

	test('beyond the forecast, the weather is unknown, typical for the month, and named as a limitation', () => {
		const place = invented('far-ahead-test-camp');
		const [recommendation] = ok(single(place, NEW_MOON, { forecasts: {} })).recommendations;
		const weatherFactor = factor(recommendation!, 'weather');
		expect(weatherFactor).toMatchObject({ range: [0, 1], known: 'unknown' });
		expect(weatherFactor.sentence).toBe('Weather not known yet. Usually about 62% of nights here are clear in January (typical, not a forecast).');
		expect(recommendation!.limitations).toContain(phrases.weatherUnknown);
	});

	// Checked a month before, so the invented places are current in December 2028.
	const current = { recheckBy: '2029-03-01', nightAccess: { value: 'open', method: 'phoned', checkedOn: '2028-11-15' }, secondReview: '2028-11-16' } as const;

	test('a meteor shower is rated with the place’s own darkness and land', () => {
		const date = '2028-12-13'; // near new Moon. In 2027 the Geminids fall under a nearly full Moon
		const [geminids] = plannableEvents(date, date, region.reference, world([], [], noon(date)).showers).filter(({ id }) => id.startsWith('meteor-shower:geminids'));
		const dark = invented('shower-dark-test-camp', current);
		const lit = invented('shower-lit-test-camp', current);
		const base = world([dark, lit], [date], noon(date));
		const result = ok(plan(request(date, date, { goal: { eventId: geminids!.id } }), { ...base, darkness: { [dark.id]: atlas(0.02), [lit.id]: atlas(10) } }));
		const [first, second] = result.recommendations;
		expect(first!.destinationId).toBe(dark.id);
		// Under city glow the low end falls past what the model covers, so the shower may show little at all.
		expect(factor(first!, 'event').range).toEqual([1, 1]);
		expect(factor(second!, 'event').range[0]).toBe(0);
		expect(first!.itinerary.find(({ kind }) => kind === 'look')!.items[0]).toBe('The Geminids: the reason for this trip');
	});

	test('an eclipse of the Moon is planned for its own night, while it can be seen', () => {
		const date = '2028-12-31';
		const [eclipse] = plannableEvents(date, date, region.reference, world([], [], noon(date)).showers).filter(({ id }) => id.startsWith('lunar-eclipse'));
		expect(eclipse!.event.kind === 'lunar-eclipse' && eclipse!.event.type).toBe('total');
		const place = invented('eclipse-test-camp', { recheckBy: '2029-03-01', nightAccess: { value: 'open', method: 'phoned', checkedOn: '2028-12-01' }, secondReview: '2028-12-02' });
		const [recommendation] = ok(single(place, date, {}, { goal: { eventId: eclipse!.id } })).recommendations;
		const event = eclipse!.event as { begins: Date; ends: Date };
		expect(recommendation!.window.from.getTime()).toBeGreaterThanOrEqual(event.begins.getTime() - 60 * MINUTE);
		expect(recommendation!.window.until.getTime()).toBeLessThanOrEqual(event.ends.getTime());
		expect(factor(recommendation!, 'event').range).toEqual([1, 1]);
	});
});

describe('hard exclusions', () => {
	const base = (places: PublishedDestination[]) => world(places, [NEW_MOON], noon(NEW_MOON));

	test.each<[string, Partial<PublishedDestination>, string]>([
		['the check has expired', { recheckBy: '2027-01-01' }, whyNot.checkExpired],
		['a problem is being looked into', { reports: [{ date: '2027-01-02', kind: 'safety', summary: 'Gate locked early', status: 'open' }] }, whyNot.reportOpen],
		['a confirmed source warns against being there after dark', { afterDarkWarning: { value: 'Do not stay after sunset.', ...checked } }, whyNot.afterDark],
		['it needs a stay and the person wants none', { nightAccess: { value: 'stay-required', ...checked } }, whyNot.needsStay]
	])('left out when %s', (_, change, reason) => {
		const place = invented('excluded-test-camp', change);
		const result = ok(plan(request(NEW_MOON, NEW_MOON, { overnight: 'no' }), base([place])));
		expect(result.recommendations).toEqual([]);
		expect(result.whyNot).toEqual([{ destinationId: place.id, name: place.name, reason }]);
	});

	test('left out when over the limit, with no route, or 3 hours away with no confirmed stay', () => {
		const [far, lost, noStay] = [invented('far-test-camp'), invented('lost-test-camp'), invented('no-stay-test-camp')];
		const trips = { [ORIGIN.id]: { [far.id]: { car: trip(200) }, [noStay.id]: { car: trip(190) } } };
		const result = ok(plan(request(NEW_MOON, NEW_MOON, { maxMinutes: 195 }), { ...base([far, lost, noStay]), trips }));
		expect(result.recommendations).toEqual([]);
		expect(result.whyNot.map(({ destinationId, reason }) => [destinationId, reason])).toEqual([
			[far.id, whyNot.overLimit(200, 195)],
			[lost.id, whyNot.noRoute(ORIGIN.name)],
			[noStay.id, whyNot.stayUnconfirmed]
		]);
	});

	test('left out in the months it is closed, but only those', () => {
		const place = invented('monsoon-test-camp', { closedMonths: { value: [1], ...checked } });
		const result = ok(plan(request(NEW_MOON), base([place])));
		expect(result.whyNot).toEqual([{ destinationId: place.id, name: place.name, night: NEW_MOON, reason: 'Closed in January' }]);
	});

	test('an unpublished place is never named, not even under "Why not…?"', () => {
		const draft = { ...invented('draft-test-camp'), status: 'draft' } as unknown as PublishedDestination;
		const result = ok(plan(request(NEW_MOON), base([draft])));
		expect(JSON.stringify(result)).not.toContain('draft-test-camp');
	});

	test('a night that is already over is left out', () => {
		const place = invented('over-test-camp');
		const result = ok(plan(request(NEW_MOON, NEW_MOON, { now: new Date(noon(NEW_MOON).getTime() + 18 * 3_600_000) }), base([place])));
		expect(result.whyNot).toEqual([{ destinationId: place.id, name: place.name, night: NEW_MOON, reason: whyNot.over }]);
	});
});

describe('requests', () => {
	const base = world([invented('request-test-camp')], [NEW_MOON], noon(NEW_MOON));
	test.each<[string, Partial<PlanRequest>, string]>([
		['an unknown starting point', { originId: 'nowhere' }, 'Choose a starting neighbourhood from the list.'],
		['dates the wrong way round', { timeline: { from: '2027-01-09', to: '2027-01-07' } }, 'The last date comes before the first.'],
		['dates that have passed', { timeline: { from: '2027-01-01', to: '2027-01-07' } }, 'The first date has already passed.'],
		['too many nights', { timeline: { from: NEW_MOON, to: '2027-03-01' } }, 'Choose at most 31 nights.'],
		['no limit', { maxMinutes: 0 }, 'Choose the longest trip you would make.'],
		['negative weights', { weights: { darkness: -1 } }, 'Each weight must be zero or more.'],
		['weights that are all zero', { weights: { darkness: 0, weather: 0, travel: 0, horizon: 0 } }, 'At least one weight must be more than zero.'],
		['an event that is not a night event in those dates', { goal: { eventId: 'solar-eclipse:2027-08-02' } }, 'That event is not a meteor shower or an eclipse of the Moon within the chosen dates.']
	])('refuses %s, saying why', (_, change, problem) => {
		const result = plan({ ...request(NEW_MOON), ...change }, base);
		expect(result).toEqual({ ok: false, problems: [problem] });
	});
});

describe('rules', () => {
	test('the presets add up to 1, and an event takes a quarter', () => {
		for (const preset of Object.values(PLAN_RULES.rank.presets)) {
			expect(preset.darkness + preset.weather + preset.travel + preset.horizon).toBeCloseTo(1, 10);
		}
		const withEvent = weightsFor({ eventId: 'x' });
		expect(withEvent.event).toBe(0.25);
		expect(withEvent.darkness + withEvent.weather + withEvent.travel + withEvent.horizon).toBeCloseTo(0.75, 10);
		expect(withEvent.darkness / withEvent.weather).toBeCloseTo(0.35 / 0.3, 10);
		expect(weightsFor('milky-way')).toMatchObject({ darkness: 0.5, weather: 0.25 });
	});

	test('the groups follow decision D8', () => {
		expect([45, 46, 179, 180].map(categoryOf)).toEqual(['quick-escape', 'worth-the-drive', 'worth-the-drive', 'destination-experience']);
	});

	test('the rush-hour allowance applies on weekday evenings only, labelled an estimate', () => {
		const route = trip(60, { cityKm: 20 });
		expect(rushAllowance(route, new Date('2027-01-07T12:00:00Z'))).toBe(19); // Thursday, 5:30 pm
		expect(rushAllowance(route, new Date('2027-01-09T12:00:00Z'))).toBe(0); // Saturday
		expect(rushAllowance(route, new Date('2027-01-07T15:00:00Z'))).toBe(0); // Thursday, 8:30 pm
		const leave = ok(single(invented('rush-test-camp'), NEW_MOON)).recommendations[0]!.itinerary[0]!;
		expect(leave.items).toContain('Includes about 10 minutes for evening traffic in the city, an estimate.');
	});

	test('itinerary times are on 5-minute marks, and leave room to get there and settle', () => {
		const [recommendation] = ok(single(invented('times-test-camp'), NEW_MOON)).recommendations;
		for (const { time } of recommendation!.itinerary) if (time) expect(time.getTime() % (5 * MINUTE)).toBe(0);
		const [leave, arrive] = recommendation!.itinerary;
		expect(arrive!.time!.getTime() - leave!.time!.getTime()).toBeGreaterThanOrEqual(60 * MINUTE);
		expect(recommendation!.window.from.getTime() - arrive!.time!.getTime()).toBeGreaterThanOrEqual(30 * MINUTE);
	});

	test('before going, every unconfirmed fact says "Call ahead to ask", with a live traffic link', () => {
		const place = invented('unconfirmed-test-camp', { parking: unknown, toilets: unknown });
		const last = ok(single(place, NEW_MOON)).recommendations[0]!.itinerary.at(-1)!;
		expect(last.items).toEqual(expect.arrayContaining(['Parking: Not confirmed. Call ahead to ask.', 'Toilets: Not confirmed. Call ahead to ask.']));
		expect(last.liveTraffic).toEqual(place.at);
	});

	test('a groups shows at most three places, and lists the rest under "Why not…?"', () => {
		const places = ['a', 'b', 'c', 'd'].map((id) => invented(`${id}-group-test-camp`));
		const result = ok(plan(request(NEW_MOON), world(places, [NEW_MOON], noon(NEW_MOON))));
		expect(result.recommendations).toHaveLength(3);
		expect(result.whyNot).toEqual([{ destinationId: 'd-group-test-camp', name: places[3]!.name, night: NEW_MOON, reason: whyNot.rankedLower }]);
	});
});

// Properties, checked over many invented worlds made from a fixed seed, so a failure can be repeated.

function random(seed: number) {
	let state = seed;
	const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
	const pick = <T>(options: readonly T[]) => options[Math.floor(next() * options.length)]!;
	return { next, pick };
}

const NIGHTS = ['2027-01-07', '2027-01-08', '2027-01-09'];

function randomWorld(seed: number): { world: PlanWorld; ask: PlanRequest } {
	const { next, pick } = random(seed);
	const places: PublishedDestination[] = [];
	const base = world([], [], noon(NIGHTS[0]!));
	const count = 3 + Math.floor(next() * 5);
	for (let i = 0; i < count; i++) {
		const id = `random-${seed}-${i}-test-camp`;
		const stayRequired = next() < 0.2;
		places.push(
			invented(id, {
				at: { lat: 12 + next(), lon: 77 + next() },
				hours:
					next() < 0.1
						? { value: { from: '06:00', until: '19:00' }, ...checked }
						: pick([unknown, { value: { from: '06:00', until: '22:00' }, ...checked }, { value: { from: '18:00', until: '06:00' }, ...checked }]),
				closedMonths: next() < 0.1 ? { value: [1], ...checked } : pick([{ value: [], ...checked }, unknown]),
				parking: pick([{ value: 'on-site', ...checked }, unknown]),
				road: pick([{ value: 'paved', ...checked }, unknown]),
				stay: pick([{ value: true, ...checked }, { value: false, ...checked }, unknown]),
				nightAccess: { value: stayRequired ? 'stay-required' : 'open', ...checked },
				recheckBy: next() < 0.1 ? '2026-12-31' : '2027-06-01',
				afterDarkWarning: next() < 0.05 ? { value: 'Do not stay after dark.', ...checked } : unknown
			})
		);
		if (next() < 0.9) {
			const minutes = 20 + Math.floor(next() * 200);
			const closures = next() < 0.2 ? [{ road: 'Invented Night Road', from: pick(['21:00', '22:00', '23:30']), until: '06:00' }] : [];
			base.trips[ORIGIN.id]![id] = { car: trip(minutes, { closures, cityKm: Math.floor(next() * 25) }) };
		}
		if (next() < 0.85) base.darkness[id] = atlas(next() < 0.5 ? next() * 0.1 : next() * 4);
		if (next() < 0.85) base.horizons[id] = flat(next() * 20);
		if (next() < 0.8) {
			const hours: HourWeather[] = NIGHTS.flatMap((date) =>
				weather(date, () => ({ cloudPct: Math.floor(next() * 100), rainChancePct: Math.floor(next() * 50), haze: next() < 0.3 ? null : next() }))
			);
			base.forecasts[id] = { fetchedAt: noon(NIGHTS[0]!), hours: hours.filter(() => next() < 0.95) };
		}
	}
	const ask = request(NIGHTS[0]!, NIGHTS[2]!, {
		maxMinutes: 120 + Math.floor(next() * 180),
		overnight: pick(['yes', 'no', 'either'] as const),
		goal: pick(['any', 'milky-way', 'meteors', 'moon-and-planets'] as const)
	});
	return { world: { ...base, destinations: places }, ask };
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('properties that must always hold', () => {
	test.each(SEEDS)('world %i: an excluded destination never appears', (seed) => {
		const { world: w, ask } = randomWorld(seed);
		const result = ok(plan(ask, w));
		const hard = new Set(result.whyNot.filter(({ night }) => !night).map(({ destinationId }) => destinationId));
		for (const r of result.recommendations) {
			expect(hard.has(r.destinationId)).toBe(false);
			expect(result.whyNot.some(({ destinationId, night }) => destinationId === r.destinationId && night === r.night && !night?.length)).toBe(false);
			expect(result.whyNot.some(({ destinationId, reason }) => destinationId === r.destinationId && reason !== whyNot.rankedLower)).toBe(false);
		}
	});

	test.each(SEEDS)('world %i: more cloud never raises a score', (seed) => {
		const { world: w, ask } = randomWorld(seed);
		const { next } = random(seed * 7919);
		for (const place of w.destinations) {
			const forecast = w.forecasts[place.id];
			if (!forecast) continue;
			const cloudier = { ...forecast, hours: forecast.hours.map((hour) => (next() < 0.5 ? { ...hour, cloudPct: Math.min(100, hour.cloudPct + Math.floor(next() * 70)) } : hour)) };
			const alone = { ...w, destinations: [place] };
			const worse = { ...alone, forecasts: { ...w.forecasts, [place.id]: cloudier } };
			// Each night's score, both ends.
			for (const night of NIGHTS) {
				const one = { ...ask, timeline: { from: night, to: night } };
				const before = ok(plan(one, alone)).recommendations[0];
				const after = ok(plan(one, worse)).recommendations[0];
				if (!before) expect(after).toBeUndefined();
				else if (after) {
					expect(after.score.low).toBeLessThanOrEqual(before.score.low + 1e-12);
					expect(after.score.high).toBeLessThanOrEqual(before.score.high + 1e-12);
				}
			}
			// And the best night never ranks higher than it did: first on the low end, then the high end.
			const best = ok(plan(ask, alone)).recommendations[0];
			const worst = ok(plan(ask, worse)).recommendations[0];
			if (!best) expect(worst).toBeUndefined();
			else if (worst) {
				expect(worst.score.low).toBeLessThanOrEqual(best.score.low + 1e-12);
				if (worst.score.low === best.score.low) expect(worst.score.high).toBeLessThanOrEqual(best.score.high + 1e-12);
			}
		}
	});

	test.each(SEEDS)('world %i: a darker sky never lowers the darkness factor', (seed) => {
		const { world: w, ask } = randomWorld(seed);
		for (const place of w.destinations) {
			const reading = w.darkness[place.id];
			if (!reading) continue;
			const alone = { ...w, destinations: [place] };
			const before = ok(plan(ask, alone)).recommendations[0];
			const after = ok(plan(ask, { ...alone, darkness: { [place.id]: atlas(reading.brightness / 3) } })).recommendations[0];
			if (!before || !after || before.night !== after.night) continue;
			expect(factor(after, 'darkness').range[0]).toBeGreaterThanOrEqual(factor(before, 'darkness').range[0] - 1e-12);
			expect(factor(after, 'darkness').range[1]).toBeGreaterThanOrEqual(factor(before, 'darkness').range[1] - 1e-12);
		}
	});

	test.each(SEEDS)('world %i: the same request gives byte-identical output, whatever order the places come in', (seed) => {
		const { world: w, ask } = randomWorld(seed);
		const first = JSON.stringify(plan(ask, w));
		expect(JSON.stringify(plan(ask, structuredClone(w)))).toBe(first);
		expect(JSON.stringify(plan(ask, { ...w, destinations: w.destinations.toReversed() }))).toBe(first);
	});

	test.each<[string, (place: PublishedDestination, w: PlanWorld) => [PublishedDestination, PlanWorld]]>([
		['parking', (p, w) => [{ ...p, parking: unknown }, w]],
		['the road', (p, w) => [{ ...p, road: unknown }, w]],
		['opening hours', (p, w) => [{ ...p, hours: unknown }, w]],
		['toilets', (p, w) => [{ ...p, toilets: unknown }, w]],
		['town light', (p, w) => [p, { ...w, darkness: { ...w.darkness, [p.id]: undefined! } }]],
		['the land around', (p, w) => [p, { ...w, horizons: { ...w.horizons, [p.id]: undefined! } }]],
		['the whole forecast', (p, w) => [p, { ...w, forecasts: { ...w.forecasts, [p.id]: undefined! } }]],
		['the haze', (p, w) => [p, { ...w, forecasts: { ...w.forecasts, [p.id]: { ...w.forecasts[p.id]!, hours: w.forecasts[p.id]!.hours.map((h) => ({ ...h, haze: null })) } } }]],
		['half the forecast', (p, w) => [p, { ...w, forecasts: { ...w.forecasts, [p.id]: { ...w.forecasts[p.id]!, hours: w.forecasts[p.id]!.hours.slice(0, 7) } } }]]
	])('an unknown %s never ranks a place above an identical one with known, good facts', (_, unknownIn) => {
		// The unknown one's id sorts first, so only the rules, not the last tie-break, can put the known one ahead.
		const known = invented('z-known-test-camp', { hours: { value: { from: '18:00', until: '06:00' }, ...checked } });
		const base = world([known], [NEW_MOON], noon(NEW_MOON));
		const [unknownPlace, changed] = unknownIn({ ...known, id: 'a-unknown-test-camp', name: 'Invented a-unknown (test)' }, {
			...base,
			trips: { [ORIGIN.id]: { ...base.trips[ORIGIN.id], 'a-unknown-test-camp': base.trips[ORIGIN.id]![known.id]! } },
			darkness: { ...base.darkness, 'a-unknown-test-camp': base.darkness[known.id]! },
			horizons: { ...base.horizons, 'a-unknown-test-camp': base.horizons[known.id]! },
			forecasts: { ...base.forecasts, 'a-unknown-test-camp': base.forecasts[known.id]! }
		});
		const clean = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
		const result = ok(
			plan(request(NEW_MOON), {
				...changed,
				destinations: [unknownPlace, known],
				darkness: clean(changed.darkness) as PlanWorld['darkness'],
				horizons: clean(changed.horizons) as PlanWorld['horizons'],
				forecasts: clean(changed.forecasts) as PlanWorld['forecasts']
			})
		);
		expect(result.recommendations.map(({ destinationId }) => destinationId)).toEqual(['z-known-test-camp', 'a-unknown-test-camp']);
	});

	test('ties always break the same way: by the shorter trip, then the id', () => {
		const places = ['m', 'b', 'x'].map((id) => invented(`${id}-tie-test-camp`));
		const w = world(places, [NEW_MOON], noon(NEW_MOON));
		const order = (destinations: PublishedDestination[]) => ok(plan(request(NEW_MOON), { ...w, destinations })).recommendations.map(({ destinationId }) => destinationId);
		expect(order(places)).toEqual(['b-tie-test-camp', 'm-tie-test-camp', 'x-tie-test-camp']);
		expect(order(places.toReversed())).toEqual(order(places));
		const shorter = { ...w.trips[ORIGIN.id], 'x-tie-test-camp': { car: trip(59) } };
		expect(ok(plan(request(NEW_MOON), { ...w, trips: { [ORIGIN.id]: shorter } })).recommendations[0]!.destinationId).toBe('x-tie-test-camp');
	});
});

describe('explanations', () => {
	const everything = SEEDS.flatMap((seed) => {
		const { world: w, ask } = randomWorld(seed);
		return [ok(plan(ask, w))];
	});
	const recommendations = everything.flatMap(({ recommendations }) => recommendations);

	test('the invented worlds give plenty to check', () => {
		expect(recommendations.length).toBeGreaterThan(50);
		expect(recommendations.some((r) => r.factors.some(({ known }) => known === 'unknown'))).toBe(true);
	});

	test('every recommendation has at least one reason', () => {
		for (const r of recommendations) expect(r.reasons.length).toBeGreaterThan(0);
	});

	test('every unknown factor appears as a limitation', () => {
		for (const r of recommendations) {
			for (const { name, known } of r.factors) if (known === 'unknown') expect(r.limitations).toContain(unknownFactor[name]);
		}
	});

	test('no technical term appears outside "Details"', () => {
		const said = everything.flatMap(({ recommendations: rs, whyNot: reasons }) => [
			...reasons.map(({ reason }) => reason),
			...rs.flatMap((r) => [
				...r.reasons,
				...r.limitations,
				...r.factors.flatMap(({ sentence }) => [sentence]),
				...r.itinerary.flatMap(({ text, items }) => [text, ...items])
			])
		]);
		expect(said.length).toBeGreaterThan(500);
		for (const line of said) for (const term of TECHNICAL) expect(line.toLowerCase(), line).not.toContain(term);
		// And the details do carry them, so the test would notice if they moved.
		expect(recommendations.flatMap((r) => r.factors.flatMap(({ details }) => details)).join(' ')).toContain('mag/arcsec²');
	});
});
