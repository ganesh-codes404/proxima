import type { BodyPosition, GeoPoint } from '../core/contracts.ts';
import { levelRange, levelWords, timesWords, type DarknessAt } from '../map/darkness.ts';
import type { HorizonAt } from '../regions/horizon.ts';
import { night as skyNight, position } from '../sky/engine.ts';
import { leftAwayFromPeak } from '../sky/events.ts';
import { starPlacer, type Direction } from '../sky/stars.ts';
import { ago } from '../tonight/words.ts';
import { rateEvent } from '../verdict/event-rating.ts';
import { lateAfter, viewingHours, type Reason, type Span } from '../verdict/verdict.ts';
import { accessSpan, closedThatNight, closureMet, leaveFor, travelFactor, travelLimitations } from './access.ts';
import { findCandidates, type Candidate } from './candidates.ts';
import { darknessLevel, darknessMoment, skyMagnitude, faintestStar, type DarknessMoment } from './darkness.ts';
import { airAt, type HazeSource } from './haze.ts';
import type { PlannableEvent } from './events.ts';
import { clearOfLand, openSkyShare } from './horizon.ts';
import { itinerary } from './itinerary.ts';
import { checkRequest } from './request.ts';
import { PLAN_RULES } from './rules.ts';
import { categoryOf, combine, compareRanked, weightsFor, type FullWeights } from './score.ts';
import type { Category, Exclusion, Factor, OpenSite, Plan, PlanRequest, PlanWorld, Recommendation, Site } from './types.ts';
import { outlookFor, weatherFactor, type HourOutlook } from './weather.ts';
import { hourSlots, longestRun, minutesOf, overlap, type Slot } from './window.ts';
import { darknessWord, eclipseName, horizonUnknownFor, notConfirmed, phrases, ratingWords, sentences, steps, targetName, unknownFactor, whyNot } from './words.ts';

// The planner: the same request and the same world always give the same plan, byte for byte. No network, no
// clock of its own, no randomness. See docs/PLANNING_ENGINE.md

const MINUTE = 60_000;
const CATEGORIES: Category[] = ['quick-escape', 'worth-the-drive', 'destination-experience'];
/** The centre of the Milky Way, from the IAU's galactic coordinates, for the year-2000 reference. Degrees. */
const MILKY_WAY_CENTRE = { ra: 266.4051, dec: -28.9362 };

type Target = { name: string; at: (point: GeoPoint, time: Date) => Direction };
type Context = { request: PlanRequest; world: PlanWorld; weights: FullWeights; event: PlannableEvent | null; target: Target | null };
type Hour = Slot & { moon: BodyPosition; direction: Direction | null; outlook: HourOutlook; darkness: DarknessMoment };
type Option = {
	candidate: Candidate;
	category: Category;
	night: string;
	minutes: number;
	unknowns: number;
	destinationId: string;
	score: { low: number; high: number };
	window: Span;
	factors: Factor[];
	reasons: string[];
	limitations: string[];
	goalLine: string | null;
};

export function plan(request: PlanRequest, world: PlanWorld): Plan {
	const checked = checkRequest(request, world);
	if ('problems' in checked) return { ok: false, problems: checked.problems };
	const context: Context = { request, world, weights: weightsFor(request.goal, request.weights), event: checked.event, target: null };
	context.target = targetFor(context);

	const { candidates, excluded } = findCandidates(request, world);
	const whyNotList: Exclusion[] = [...excluded];
	const best: Option[] = [];
	for (const candidate of candidates) {
		const { top, leftOut } = bestNight(context, candidate, checked.nights);
		// A place suggested on one night does not need the others explained.
		if (top) best.push(top);
		else whyNotList.push(...leftOut);
	}

	const recommendations: Recommendation[] = [];
	for (const category of CATEGORIES) {
		const ranked = best.filter((option) => option.category === category).toSorted(compareRanked);
		for (const option of ranked.slice(0, PLAN_RULES.rank.perCategory)) recommendations.push(recommend(context, option));
		for (const { candidate, night } of ranked.slice(PLAN_RULES.rank.perCategory)) {
			whyNotList.push({ destinationId: candidate.site.id, name: candidate.site.name, night, reason: whyNot.rankedLower });
		}
	}
	return { ok: true, recommendations, whyNot: whyNotList, details: planDetails(context) };
}

/**
 * A plan for places nobody has checked: the darkest areas trips reach, and a spot the person chose (Phase 11,
 * docs/PLANNING_ENGINE.md section 15). Each gets its best night, in the order given, or the reason it has none.
 * They are never ranked against checked destinations, and never mixed with them.
 */
export function planOpen(request: PlanRequest, world: PlanWorld, sites: OpenSite[]): Plan {
	const checked = checkRequest(request, world);
	if ('problems' in checked) return { ok: false, problems: checked.problems };
	const context: Context = { request, world, weights: weightsFor(request.goal, request.weights), event: checked.event, target: null };
	context.target = targetFor(context);
	const origin = world.region.origins.find(({ id }) => id === request.originId)!;

	const recommendations: Recommendation[] = [];
	const whyNotList: Exclusion[] = [];
	for (const open of sites) {
		const site: Site = { kind: open.kind, id: open.id, name: open.name, at: open.at, destination: null, open };
		const trip = world.trips[request.originId]?.[open.id]?.[request.mode];
		if (!trip) {
			whyNotList.push({ destinationId: open.id, name: open.name, reason: whyNot.noRoute(origin.name) });
			continue;
		}
		// Only a spot can be beyond the limit: the person chose it. Nobody knows of a stay in an area.
		const staying = open.kind === 'spot' && request.overnight === 'yes';
		// A trip of 3 hours or more needs a stay (decision D8). Only the person can confirm one at their spot.
		if (trip.minutes >= PLAN_RULES.travel.stayFrom && !staying) {
			whyNotList.push({ destinationId: open.id, name: open.name, reason: open.kind === 'spot' ? whyNot.spotNeedsStay : whyNot.stayUnconfirmed });
			continue;
		}
		const { top, leftOut } = bestNight(context, { site, trip, staying }, checked.nights);
		if (top) recommendations.push(recommend(context, top));
		else whyNotList.push(...leftOut);
	}
	return { ok: true, recommendations, whyNot: whyNotList, details: planDetails(context) };
}

function bestNight(context: Context, candidate: Candidate, nights: string[]): { top: Option | null; leftOut: Exclusion[] } {
	const { request } = context;
	const travel = travelFactor(candidate.site.destination, candidate.trip, request.maxMinutes, request.mode);
	const leftOut: Exclusion[] = [];
	let top: Option | null = null;
	for (const date of nights) {
		const option = judgeNight(context, candidate, date, travel);
		if ('reason' in option) leftOut.push({ destinationId: candidate.site.id, name: candidate.site.name, night: date, reason: option.reason });
		else if (!top || compareRanked(option, top) < 0) top = option;
	}
	return { top, leftOut };
}

function planDetails(context: Context): string[] {
	const { weights } = context;
	const { darkness } = PLAN_RULES;
	return [
			`Weights: darkness ${weights.darkness.toFixed(2)}, weather ${weights.weather.toFixed(2)}, travel ${weights.travel.toFixed(2)}, horizon ${weights.horizon.toFixed(2)}${weights.event ? `, event ${weights.event.toFixed(2)}` : ''}.`,
			'Ranked by the low end of each range, then the high end, then the shorter trip.',
			`Darkness overhead: town light by two models, the ends of each range: the 2025 sky glow (the 2015 atlas raised by satellite light's growth since 2014) and Hotham's 2026 rule on NASA Black Marble 2025 light; natural sky ${darkness.naturalSky} mcd/m² (${darkness.naturalSkyMagnitude} mag/arcsec²), moonlight from Krisciunas and Schaefer 1991 with ±${darkness.moonlightError * 100}%, faintest star from Crumey 2014 equation 53 with field factor F = ${darkness.fieldFactor}.`,
			`Haze: each night's stars are dimmed by k = ${darkness.cleanAirExtinction} + ${darkness.hazeExtinction} × aerosol optical depth magnitudes, the same k scattering moonlight: from the forecast, or the typical haze for the month (NASA VIIRS Deep Blue, 2012 to 2025). On a moonless night, a place's own darkness is given without haze.`
	];
}

function targetFor({ request, event, world }: Context): Target | null {
	if (request.goal === 'milky-way') return { name: targetName.milkyWay, at: (point, time) => starPlacer(point, time)(MILKY_WAY_CENTRE.ra, MILKY_WAY_CENTRE.dec) };
	if (event?.event.kind === 'lunar-eclipse') return { name: targetName.moon, at: (point, time) => position('Moon', point, time) };
	if (event?.event.kind === 'meteor-shower') {
		const { showerId } = event.event;
		const { radiant } = world.showers.find(({ id }) => id === showerId)!;
		return { name: targetName.shower, at: (point, time) => starPlacer(point, time)(radiant.ra, radiant.dec) };
	}
	return null;
}

const middle = ({ from, until }: Span) => new Date((from.getTime() + until.getTime()) / 2);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

/** One destination on one night: an option to rank, or the reason it is left out. */
function judgeNight(context: Context, candidate: Candidate, date: string, travel: Factor): Option | { reason: string } {
	const { request, world, event, target } = context;
	const { site, trip, staying } = candidate;
	const { destination } = site;
	if (destination && closedThatNight(destination, date)) return { reason: whyNot.closedMonth(date) };

	const sky = skyNight(site.at, date);
	let base: Span | null;
	if (request.goal === 'moon-and-planets') base = viewingHours(sky);
	else if (event?.event.kind === 'lunar-eclipse') {
		const viewing = viewingHours(sky);
		base = viewing && overlap(viewing, { from: event.event.begins, until: event.event.ends });
		if (!base) return { reason: whyNot.targetHidden(targetName.moon) };
	} else base = sky.darkFrom && sky.darkUntil ? { from: sky.darkFrom, until: sky.darkUntil } : null;
	if (!base) return { reason: whyNot.noDark };

	const access = destination ? accessSpan(destination.hours, date) : null;
	const open = access ? overlap(base, access) : base;
	if (!open) return { reason: whyNot.hoursLeaveNone };
	if (open.until <= request.now) return { reason: whyNot.over };
	const ahead = overlap(open, { from: request.now, until: open.until })!;
	const slots = hourSlots(ahead);
	if (!slots.length) return { reason: ahead.from > open.from ? whyNot.over : whyNot.hoursLeaveNone };

	// Hours that can be reached and left again without meeting a road closed at night. Decided before the
	// weather, so more cloud can never open up a night.
	const settle = PLAN_RULES.window.settleMinutes * MINUTE;
	const met = slots.map((slot) => {
		const arrive = new Date(slot.from.getTime() - settle);
		const journeys = [{ from: leaveFor(trip, arrive).leave, until: arrive }];
		if (!staying) journeys.push({ from: slot.until, until: new Date(slot.until.getTime() + trip.minutes * MINUTE) });
		return closureMet(trip, date, journeys);
	});
	const reachable = slots.filter((_, i) => met[i] === null);
	const blocked = met.find((meeting) => meeting !== null) ?? null;
	if (!reachable.length) return { reason: whyNot.closure(blocked!.closure.road, blocked!.span.from, blocked!.span.until) };

	const atlas: DarknessAt | null = world.darkness[site.id] ?? null;
	const profile: HorizonAt | null = world.horizons[site.id] ?? null;
	const countMoon = request.goal !== 'moon-and-planets';
	const forecast = world.forecasts[site.id];
	const hours: Hour[] = reachable.map((slot) => {
		const time = middle(slot);
		const moon = position('Moon', site.at, time);
		const hazeNow = forecast?.hours.find(({ time: hour }) => Date.parse(hour) === slot.hourStart.getTime())?.haze;
		return {
			...slot,
			moon,
			direction: target ? target.at(site.at, time) : null,
			outlook: outlookFor(world.forecasts[site.id], slot),
			darkness: darknessMoment(atlas, countMoon ? moon : null, airAt(site.at, time, hazeNow))
		};
	});
	const usable = target ? hours.filter((hour) => clearOfLand(profile, hour.direction!)) : hours;
	if (!usable.length) return { reason: whyNot.targetHidden(target!.name) };
	if (usable.every(({ outlook }) => outlook.grade === 'poor')) return { reason: whyNot.allPoor(commonCause(usable)) };

	// Good hours if they last long enough, otherwise mixed ones. Whether a night has a window then depends only
	// on its hours that are not poor, so more cloud can never give a night a window it did not have.
	const shortest = PLAN_RULES.window.shortestMinutes;
	const good = longestRun(usable, ({ outlook }) => outlook.grade === 'good');
	const run = minutesOf(good) >= shortest ? good : longestRun(usable, ({ outlook }) => outlook.grade !== 'poor');
	if (minutesOf(run) < shortest) return { reason: whyNot.shortWindow };
	const window = { from: run[0]!.from, until: run.at(-1)!.until };

	const limitations: string[] = [];
	const darkness = darknessFactor(atlas, usable, countMoon, limitations);
	const weather = weatherFactor(
		usable.map(({ outlook }) => outlook),
		world.clearNights,
		site.at,
		usable[0]!.from,
		date
	);
	const horizon = horizonFactor(profile, target, usable, hours, destination?.horizonNotes.value ?? null, site);
	const factors = [darkness, weather, travel, horizon];
	let goalLine = request.goal === 'milky-way' ? steps.milkyWay(window.from, window.until) : null;
	if (event) {
		factors.push(eventFactor(context, event, usable, profile, atlas));
		goalLine = steps.event(eventTitle(context, event));
	}
	const category = categoryOf(trip.minutes);
	const score = combine(factors, context.weights);

	// Limitations: nothing checked, then every unknown, then what could make the night worse.
	const unknownWords = (name: Factor['name']) => (name === 'horizon' ? horizonUnknownFor[site.kind] : unknownFactor[name]);
	limitations.unshift(
		...(site.kind === 'area' ? [phrases.areaUnchecked, ...site.open.cautions] : site.kind === 'spot' ? [phrases.spotUnchecked] : []),
		...factors.filter(({ known }) => known === 'unknown').map(({ name }) => unknownWords(name))
	);
	const graded = usable.filter(({ outlook }) => outlook.grade !== null);
	if (weather.known === 'forecast' && graded.length < usable.length) limitations.push(phrases.weatherPartlyUnknown);
	if (graded.some(({ outlook }) => outlook.grade !== 'good')) limitations.push(phrases.clouds);
	if (graded.some(({ outlook }) => outlook.grade === 'good' && !outlook.hazeKnown)) limitations.push(phrases.hazeUnknown);
	if (forecast && graded.length && request.now.getTime() - forecast.fetchedAt.getTime() > PLAN_RULES.weather.staleAfterHours * 60 * MINUTE) {
		limitations.push(sentences.forecastAge(ago(forecast.fetchedAt, request.now)));
	}
	if (destination) {
		limitations.push(...travelLimitations(destination));
		if (destination.hours.value === null) limitations.push(phrases.hoursUnknown);
		if (destination.closedMonths.value === null) limitations.push(phrases.monthsUnknown);
	}
	if (site.kind === 'spot') {
		limitations.push(phrases.spotRoute);
		if (trip.minutes > request.maxMinutes) limitations.push(sentences.overYourLimit(trip.minutes, request.maxMinutes));
	}
	if (blocked) limitations.push(sentences.closureLimits(blocked.closure.road, blocked.span.from, blocked.span.until));
	const late = lateAfter(date);
	if (window.from >= late) limitations.push(phrases.lateStart);
	if (!staying && window.until.getTime() + trip.minutes * MINUTE > late.getTime()) {
		limitations.push(phrases.lateHome);
		if (destination?.stay.value === true) limitations.push(phrases.stayInstead);
	}
	if (!staying && request.overnight === 'yes') limitations.push(phrases.noStayHere);

	// Reasons: what this place and night have going for them. An area is there because it is the darkest.
	const reasons: string[] = site.kind === 'area' ? [sentences.darkestWithin(site.open.within)] : [];
	const level = atlas ? darknessLevel(mean(usable.map(({ darkness: d }) => d.moonless.low))) : null;
	// A dark place is no reason to go on a night when moonlight hides half its stars.
	if ((level === 'excellent' || level === 'good') && !limitations.includes(phrases.moonlight)) reasons.push(darknessWord[level]);
	if (weather.range[0] >= 0.75) reasons.push(phrases.goodVisibility);
	if (category === 'quick-escape') reasons.push(phrases.easyToReach);
	else if (level === 'excellent' && !limitations.includes(phrases.moonlight)) reasons.push(phrases.longerButDarker);
	if (event && factors.at(-1)!.range[0] >= 1) reasons.push(sentences.eventGood(eventTitle(context, event)));
	if (!reasons.length) reasons.push(site.kind === 'spot' ? phrases.yourSpot : phrases.balance);

	const unknowns = (destination ? notConfirmed(destination).length : 0) + factors.filter(({ known }) => known === 'unknown').length;
	return { candidate, category, night: date, minutes: trip.minutes, unknowns, destinationId: site.id, score, window, factors, reasons, limitations, goalLine };
}

function commonCause(hours: Hour[]): Reason | undefined {
	const counts = new Map<Reason, number>();
	for (const { outlook } of hours) for (const cause of outlook.causes) counts.set(cause, (counts.get(cause) ?? 0) + 1);
	return [...counts].toSorted((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

function darknessFactor(atlas: DarknessAt | null, hours: Hour[], countMoon: boolean, limitations: string[]): Factor {
	const low = mean(hours.map(({ darkness }) => darkness.withMoon.low));
	const high = mean(hours.map(({ darkness }) => darkness.withMoon.high));
	const moonless: [number, number] = [mean(hours.map(({ darkness }) => darkness.moonless.low)), mean(hours.map(({ darkness }) => darkness.moonless.high))];
	const middle = { withMoon: mean(hours.map(({ darkness }) => darkness.middle.withMoon)), moonless: mean(hours.map(({ darkness }) => darkness.middle.moonless)) };
	const sky = mean(hours.map(({ darkness }) => darkness.sky));
	const source = "Town light by two models: the 2025 sky glow, the world atlas of artificial night sky brightness (2015) raised by NASA Black Marble satellite light, 2014 to 2025, and Hotham's 2026 rule on the same 2025 light (CC BY 4.0); Krisciunas and Schaefer 1991; Crumey 2014; d3-celestial star catalogue";
	if (!atlas) return { name: 'darkness', range: [low, high], known: 'unknown', source, sentence: sentences.darknessUnknown, details: [] };

	const moonMatters = countMoon && middle.withMoon <= middle.moonless * PLAN_RULES.darkness.moonInterferes;
	if (moonMatters) limitations.push(phrases.moonlight);
	if (atlas.change?.verdict === 'may-have-brightened') limitations.push(phrases.brighter);
	const sentence = [sentences.darkness(darknessLevel(moonless[0]), moonless)];
	const air = hours.map(({ darkness: d }) => d.air?.source).filter((s): s is HazeSource => s !== undefined);
	const haze: HazeSource = air.includes('forecast') ? 'forecast' : air.includes('typical') ? 'typical' : 'assumed';
	if (Math.abs(middle.withMoon - middle.moonless) >= 0.025) sentence.push(sentences.darknessTonight([low, high], countMoon, haze, hours[0]!.from));
	return {
		name: 'darkness',
		range: [low, high],
		known: 'modelled',
		source,
		sentence: sentence.join(' '),
		details: [
			atlas.second == null
				? `Town light in 2025 ${atlas.brightness} mcd/m², ${Number(atlas.timesNatural.toPrecision(3))} times the natural sky, level ${atlas.band}.`
				: `Town light in 2025 by two models: ${atlas.brightness} mcd/m² by the 2025 sky glow and ${atlas.second} by Hotham's rule, ${timesWords(atlas)} the natural sky, ${levelWords(levelRange(atlas))}. The brighter gives the low end of the range.`,
			...(atlas.change?.ratio ? [`Satellite light grew ${atlas.change.ratio} times from ${atlas.change.fromYear} to ${atlas.change.toYear}; the town light above counts it.`] : []),
			`Average sky overhead about ${skyMagnitude(sky).toFixed(2)} mag/arcsec², faintest star about magnitude ${faintestStar(sky * 1e-3, PLAN_RULES.darkness.fieldFactor).toFixed(2)}.`
		]
	};
}

function horizonFactor(profile: HorizonAt | null, target: Target | null, usable: Hour[], hours: Hour[], note: string | null, site: Site): Factor {
	const source = 'Copernicus DEM GLO-30, worked out by Cosmos';
	const visitor = note ? ` ${sentences.visitorsNoted(note)}` : '';
	if (!profile) return { name: 'horizon', range: [0, 1], known: 'unknown', source, sentence: `${horizonUnknownFor[site.kind]}.${visitor}`, details: [] };
	if (target) {
		const part = minutesTotal(usable) / minutesTotal(hours);
		return {
			name: 'horizon',
			range: [part, part],
			known: 'modelled',
			source,
			sentence: sentences.targetClear(target.name, part) + visitor,
			details: [`Counted while at least ${PLAN_RULES.horizon.targetClearance}° above the land in its direction, at the middle of each hour.`]
		};
	}
	const open = openSkyShare(profile);
	return {
		name: 'horizon',
		range: [open, open],
		known: 'modelled',
		source,
		sentence: sentences.openSky(1 - open) + visitor,
		details: [`Share of the sky above ${PLAN_RULES.horizon.openSkyAbove}° altitude left open by the land, weighted by solid angle. Highest land ${profile.highest.degrees.toFixed(1)}° at azimuth ${profile.highest.toward}°.`]
	};
}

const minutesTotal = (spans: Span[]) => spans.reduce((total, { from, until }) => total + (until.getTime() - from.getTime()) / MINUTE, 0);

function eventTitle({ world }: Context, { event }: PlannableEvent): string {
	if (event.kind === 'meteor-shower') return `the ${world.showers.find(({ id }) => id === event.showerId)!.name}`;
	const name = eclipseName(event);
	return `the ${name[0]!.toLowerCase()}${name.slice(1)}`;
}

/** Today's event rating, with the place's darkness in place of a perfect sky and its land in place of a flat one. */
function eventFactor(context: Context, { event }: PlannableEvent, usable: Hour[], profile: HorizonAt | null, atlas: DarknessAt | null): Factor {
	const value = (rating: keyof typeof PLAN_RULES.eventValue) => PLAN_RULES.eventValue[rating];
	if (event.kind === 'lunar-eclipse') {
		const seen = { from: usable[0]!.from, until: usable.at(-1)!.until };
		const high = rateEvent({ ...event, seen, visible: true }, null);
		const low = profile ? high : rateEvent({ ...event, seen: null, visible: false }, null);
		return {
			name: 'event',
			range: [value(low), value(high)],
			known: profile ? 'modelled' : 'unknown',
			source: 'astronomy-engine, with the land around the place',
			sentence: sentences.eclipseSeen(ratingWords[high]),
			details: [`Moon clear of the land from ${seen.from.toISOString()} to ${seen.until.toISOString()}.`]
		};
	}
	const shower = context.world.showers.find(({ id }) => id === event.showerId)!;
	// The rate a person could hope for in each hour: the ideal-sky rate, cut by the radiant's height, the time
	// from the peak, and the place's darkness, Moon included, in place of a perfect sky.
	const rates = usable.map((hour) => {
		const reach = Math.max(0, Math.sin((hour.direction!.altitude * Math.PI) / 180));
		const rate = shower.hourlyRate * reach * leftAwayFromPeak(event.peak, middle(hour), shower.fadesPerDegree);
		return { hour, low: profile ? rate * hour.darkness.withMoon.low : 0, high: rate * hour.darkness.withMoon.high };
	});
	const top = rates.reduce((a, b) => (b.high > a.high ? b : a));
	const lowest = Math.max(...rates.map(({ low }) => low));
	const moon = { moonUp: top.hour.moon.altitude > 0, moonLit: top.hour.moon.lit };
	const rate = (most: number) => rateEvent({ ...event, ...moon, mostPerHour: most }, null);
	const [low, high] = [rate(lowest), rate(top.high)];
	return {
		name: 'event',
		range: [value(low), value(high)],
		known: profile && atlas ? 'modelled' : 'unknown',
		source: `${shower.name}: published rate and radiant, with this place's darkness and land`,
		sentence: sentences.meteors([Math.round(lowest), Math.round(top.high)], ratingWords[high]),
		details: [`Ideal-sky rate ${shower.hourlyRate} an hour, scaled by the radiant's height, the time from the peak and the darkness factor.`]
	};
}

function recommend(context: Context, option: Option): Recommendation {
	const { request, world } = context;
	const { candidate } = option;
	const origin = world.region.origins.find(({ id }) => id === request.originId)!;
	return {
		destinationId: option.destinationId,
		kind: candidate.site.kind,
		name: candidate.site.name,
		category: option.category,
		night: option.night,
		window: option.window,
		score: option.score,
		factors: option.factors,
		reasons: option.reasons,
		limitations: option.limitations,
		itinerary: itinerary({
			site: candidate.site,
			origin,
			mode: request.mode,
			trip: candidate.trip,
			staying: candidate.staying,
			window: option.window,
			goalLine: option.goalLine
		})
	};
}
