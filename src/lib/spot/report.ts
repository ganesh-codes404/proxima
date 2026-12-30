import { meteorShowers } from '#content/meteor-showers.ts';
import { clearPct, type ClearNights } from '../coming-up/clear-nights.ts';
import { eventName } from '../coming-up/words.ts';
import type { BodyName, GeoPoint, HourWeather, Night } from '../core/contracts.ts';
import { addDays, nightSpan } from '../core/night.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { darknessLevel, darknessMoment, type DarknessLevel } from '../planner/darkness.ts';
import { airAt, hourAt, type Air } from '../planner/haze.ts';
import { apparentSun, night as nightAt, position, twilight } from '../sky/engine.ts';
import { createSkyEngine } from '../sky/events.ts';
import { starPlacer } from '../sky/stars.ts';
import { whatToSee, type ThingToSee } from '../tonight/looking.ts';
import { clock, compass, type Tone } from '../tonight/words.ts';
import { gradeHour, judge, type Grade } from '../verdict/verdict.ts';
import type { SpotHorizon } from './horizon.ts';

// A whole night at one spot, from sunset to sunrise: when the sky is at its best and why, what to look for, and how
// the land around the spot changes the view. The same models as the rest of Cosmos (the sky engine, the darkness
// model with Moon and haze, the cloud verdict), so a spot and a checked destination are judged alike. Pure: the
// same spot, night and data always give the same report.

const MINUTE = 60_000;
const STEP = 10 * MINUTE;
/** The middle of our galaxy, where the Milky Way looks brightest. Year-2000 coordinates, in degrees (IAU). */
const GALAXY_CENTRE = { ra: 266.4051, dec: -28.9362 };
/** Degrees above the land the Milky Way's centre must stand to be worth looking for: low down, haze swallows it. */
const CORE_CLEARS = 10;
/** Degrees above the land a planet must stand to be easy to find. */
const PLANET_CLEARS = 5;
/** Planets bright enough to find without knowing where to look. Mercury only in twilight. */
const BRIGHT_PLANETS = ['Venus', 'Jupiter', 'Saturn', 'Mars'] as const satisfies BodyName[];
/** A window keeps going while the sky stays this close to its best. */
const NEAR_BEST = 0.85;
/** Cosmos's weather service forecasts cloud this many days ahead, today included. */
export const FORECAST_DAYS = 9;
/** The Sun's radius, in degrees: sunset is when its top edge meets the land. */
const SUN_RADIUS = 0.27;

const sky = createSkyEngine({ meteorShowers: () => meteorShowers });

export type SpotNight = {
	at: GeoPoint;
	/** The evening's date, YYYY-MM-DD, India time. */
	date: string;
	now: Date;
	/** The 2025 sky glow at the spot. Null where it has no value: stars then are not counted. */
	darkness: DarknessAt | null;
	horizon: SpotHorizon | null;
	/** The latest forecast for the spot's 10 km square, or null without one. */
	forecast: { hours: HourWeather[]; asOf: string } | null;
	clearNights: ClearNights | null;
	/** Metres the spot stands above the land around it. Height lifts it above some of the haze. */
	aboveGround: number;
};

export type Times = Night & {
	civilDusk: Date | null;
	nauticalDusk: Date | null;
	nauticalDawn: Date | null;
	civilDawn: Date | null;
};

export type Sample = {
	time: Date;
	sun: number;
	moon: { altitude: number; azimuth: number; lit: number };
	/** The Sun 18 degrees or more below the horizon. */
	dark: boolean;
	/** The share of a truly dark sky's stars, low and high, with Moon and haze. Null in twilight, or where darkness is unknown. */
	stars: [number, number] | null;
	cloudPct: number | null;
	rainPct: number | null;
	grade: Grade | null;
	/** Percent of nights clear here at this time of year, when there is no forecast. */
	clearPct: number | null;
	air: Air;
	/** The Milky Way's centre: altitude, direction, and how far it stands above the land there. */
	core: { altitude: number; azimuth: number; aboveLand: number };
	/** How good the sky is for stars, 0 to 1, for finding the best hours. Not shown. */
	quality: number;
};

export type MomentKind =
	| 'sunset'
	| 'civil-dusk'
	| 'nautical-dusk'
	| 'dark'
	| 'moonrise'
	| 'moonset'
	| 'planet-rise'
	| 'planet-set'
	| 'core-rise'
	| 'core-set'
	| 'best-from'
	| 'best-until'
	| 'event'
	| 'dawn'
	| 'nautical-dawn'
	| 'civil-dawn'
	| 'sunrise';
export type Moment = { time: Date; kind: MomentKind; title: string; text: string };

export type SunView = {
	/** Sunset or sunrise on flat ground, as published. */
	time: Date;
	azimuth: number;
	/** When the Sun's top edge meets the land as seen from the spot, or null without a horizon. */
	overLand: Date | null;
	landDegrees: number | null;
	cloudPct: number | null;
	clearPct: number | null;
};

export type Basis = 'forecast' | 'typical' | 'none';

export type NightReport = {
	date: string;
	/** The moment the report was made for: on a night under way, what is past is no longer advice. */
	now: Date;
	at: GeoPoint;
	/** The night is over, or nearly. */
	over: boolean;
	times: Times;
	samples: Sample[];
	basis: Basis;
	forecastAsOf: string | null;
	/** The date a forecast will first cover this night, when it is too far ahead. */
	forecastFrom: string | null;
	verdict: { answer: string; tone: Tone; line: string };
	best: { from: Date; until: Date; peak: Date; stars: [number, number] | null; why: string[] } | null;
	/** Why there is no best stretch, when there is none: the Moon fills the dark hours, cloud does, or town light. */
	noWindow: 'moon' | 'cloud' | 'glow' | null;
	level: DarknessLevel | null;
	moments: Moment[];
	sunset: SunView | null;
	sunrise: SunView | null;
	core: { from: Date; until: Date; highest: number; toward: number } | null;
	/** The next night the Milky Way's centre is well up in a moonless, dark sky, when it is not up on this one. */
	nextCore: { date: string; from: Date; until: Date } | null;
	things: ThingToSee[];
};

const sunAltitude = (at: GeoPoint, time: Date) => position('Sun', at, time).altitude;

/** The land's height toward a direction, in degrees, or 0 without a horizon. */
export function landToward(horizon: SpotHorizon | null, azimuth: number): number {
	if (!horizon) return 0;
	return horizon.degrees[((Math.round(azimuth) % 360) + 360) % 360] ?? 0;
}

export const nightTimes = (at: GeoPoint, date: string): Times => ({ ...nightAt(at, date), ...twilight(at, date) });

function sample(input: SpotNight, time: Date): Sample {
	const { at, darkness, horizon, forecast, clearNights, aboveGround } = input;
	const sun = sunAltitude(at, time);
	const moon = position('Moon', at, time);
	const hour = hourAt(forecast?.hours, time);
	const air = airAt(at, time, hour?.haze ?? null, { aboveGround });
	const dark = sun <= -18;
	const moment = darknessMoment(darkness, moon, air);
	const stars: [number, number] | null = dark && darkness ? [moment.withMoon.low, moment.withMoon.high] : null;
	const graded = hour ? gradeHour(hour) : null;
	const typical = hour ? null : clearPct(clearNights, at, time);
	const place = starPlacer(at, time)(GALAXY_CENTRE.ra, GALAXY_CENTRE.dec);
	const middle = darkness ? (moment.withMoon.low + moment.withMoon.high) / 2 : moment.withMoon.high;
	// Only a forecast shapes the hours. The usual weather is two numbers a night, evening and before dawn, too coarse to.
	const clear = hour ? (1 - hour.cloudPct / 100) * (hour.rainChancePct >= 60 ? 0.3 : hour.rainChancePct >= 30 ? 0.7 : 1) : 1;
	return {
		time,
		sun,
		moon: { altitude: moon.altitude, azimuth: moon.azimuth, lit: moon.lit },
		dark,
		stars,
		cloudPct: hour?.cloudPct ?? null,
		rainPct: hour?.rainChancePct ?? null,
		grade: graded?.grade ?? null,
		clearPct: typical,
		air,
		core: { altitude: place.altitude, azimuth: place.azimuth, aboveLand: place.altitude - landToward(horizon, place.azimuth) },
		quality: dark ? middle * clear : 0
	};
}

/** The minute the Sun's top edge meets the land, near sunset or sunrise. Null when it never does in that hour. */
function sunOverLand(at: GeoPoint, horizon: SpotHorizon, around: Date, setting: boolean): Date | null {
	const above = (time: Date) => {
		const { altitude, azimuth } = apparentSun(at, time);
		return altitude + SUN_RADIUS > landToward(horizon, azimuth);
	};
	const from = around.getTime() - 60 * MINUTE;
	let last = above(new Date(from));
	for (let t = from + MINUTE; t <= around.getTime() + 40 * MINUTE; t += MINUTE) {
		const now = above(new Date(t));
		if (setting && last && !now) return new Date(t - MINUTE);
		if (!setting && !last && now) return new Date(t);
		last = now;
	}
	return null;
}

function sunView(input: SpotNight, time: Date | null, setting: boolean): SunView | null {
	if (!time) return null;
	const { azimuth } = apparentSun(input.at, time);
	const hour = hourAt(input.forecast?.hours, time);
	const overLand = input.horizon ? sunOverLand(input.at, input.horizon, time, setting) : null;
	return {
		time,
		azimuth,
		overLand,
		landDegrees: input.horizon ? landToward(input.horizon, azimuth) : null,
		cloudPct: hour?.cloudPct ?? null,
		clearPct: hour ? null : clearPct(input.clearNights, input.at, time)
	};
}

/**
 * The best stretch of the night: of the runs of samples that stay near the night's best, the one with the most
 * good sky in it, so a long run a shade below the top beats a few minutes at it.
 */
function bestWindow(samples: Sample[]): { from: number; until: number; peak: number } | null {
	let top = 0;
	for (const s of samples) if (s.dark && s.quality > top) top = s.quality;
	if (top < 0.05) return null;
	const floor = top * NEAR_BEST;
	const good = (s: Sample) => s.dark && s.quality >= floor && s.grade !== 'poor';
	let chosen: { from: number; until: number; sum: number } | null = null;
	for (let i = 0; i < samples.length; i++) {
		if (!good(samples[i]!)) continue;
		let until = i;
		let sum = samples[i]!.quality;
		while (until < samples.length - 1 && good(samples[until + 1]!)) sum += samples[++until]!.quality;
		if (!chosen || sum > chosen.sum) chosen = { from: i, until, sum };
		i = until;
	}
	if (!chosen) return null;
	// When the sky stays at its best for a while, the middle of that stretch stands for it.
	const run = samples.slice(chosen.from, chosen.until + 1);
	const runTop = Math.max(...run.map((s) => s.quality));
	const level = run.flatMap((s, i) => (s.quality >= runTop * 0.99 ? [chosen.from + i] : []));
	return { from: chosen.from, until: chosen.until, peak: level[Math.floor((level.length - 1) / 2)]! };
}

/** Times when something crosses a line, from samples: [rises, sets] pairs as moments. */
function crossings(samples: Sample[], isUp: (s: Sample, i: number) => boolean): { time: Date; up: boolean }[] {
	const found: { time: Date; up: boolean }[] = [];
	for (let i = 1; i < samples.length; i++) {
		const before = isUp(samples[i - 1]!, i - 1);
		const now = isUp(samples[i]!, i);
		if (before !== now) found.push({ time: samples[i]!.time, up: now });
	}
	return found;
}

const percent = (lit: number) => `${Math.round(lit * 100)}%`;

/** Why the best hours begin and end where they do, and what the Moon does in them, in plain words. */
function windowWords(inside: Sample[], times: Times, from: Date, until: Date, basis: Basis): string[] {
	const near = (a: Date | null, b: Date, minutes = 20) => !!a && Math.abs(a.getTime() - b.getTime()) <= minutes * MINUTE;
	const why: string[] = [];
	const starts = near(times.darkFrom, from) ? 'as twilight ends' : near(times.moonset, from) ? 'once the Moon sets' : basis === 'forecast' ? 'as the forecast clears' : null;
	const ends = near(times.darkUntil, until) ? 'dawn' : near(times.moonrise, until) ? 'the Moon rises' : basis === 'forecast' ? 'cloud is forecast to build' : null;
	if (starts && ends) why.push(`It starts ${starts} and lasts until ${ends}.`);
	else if (starts) why.push(`It starts ${starts}.`);
	else if (ends) why.push(`It lasts until ${ends}.`);
	const up = inside.filter((s) => s.moon.altitude > 0);
	const lit = times.moonLit;
	const thin = lit < 0.35;
	const inWindow = (time: Date | null) => !!time && time > from && time < until;
	if (lit < 0.05) why.push('There is almost no Moon this night.');
	else if (!up.length) why.push('The Moon is down for all of it.');
	else if (up.length === inside.length) why.push(`The Moon is up throughout, ${percent(lit)} lit${thin ? ', too thin to brighten the sky much' : ', so the faintest stars fade'}.`);
	else if (inWindow(times.moonrise)) why.push(`The Moon rises at ${clock(times.moonrise!)}, ${percent(lit)} lit${thin ? ', too thin to brighten the sky much' : ''}.`);
	else if (inWindow(times.moonset)) why.push(`The Moon sets at ${clock(times.moonset!)}.`);
	return why;
}

export function nightReport(input: SpotNight): NightReport {
	const { at, date, now, forecast } = input;
	const times = nightTimes(at, date);
	const start = times.sunset ?? nightSpan(date).start;
	const end = times.sunrise ?? nightSpan(date).end;
	const samples: Sample[] = [];
	for (let t = Math.ceil(start.getTime() / STEP) * STEP; t <= end.getTime(); t += STEP) samples.push(sample(input, new Date(t)));

	const darkSamples = samples.filter((s) => s.dark);
	const forecastCovers = !!forecast && darkSamples.length > 0 && darkSamples.filter((s) => s.cloudPct !== null).length >= darkSamples.length * 0.8;
	const typicalKnown = darkSamples.some((s) => s.clearPct !== null);
	const basis: Basis = forecastCovers ? 'forecast' : typicalKnown ? 'typical' : 'none';
	const over = now >= end || (times.darkUntil !== null && now >= times.darkUntil);
	const today = new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
	const firstForecast = addDays(date, -(FORECAST_DAYS - 1));
	const forecastFrom = !forecastCovers && firstForecast > today ? firstForecast : null;

	// On a night already under way, only the hours still to come can be the best.
	const window = bestWindow(samples.map((s) => (s.time.getTime() + STEP <= now.getTime() ? { ...s, quality: 0, dark: false } : s)));
	const level = input.darkness ? darknessLevel(darknessMoment(input.darkness, null).moonless.low) : null;
	let best: NightReport['best'] = null;
	// A dark stretch shorter than this is not worth going out for: the Moon fills nearly all the dark hours.
	const long = window && samples[window.until]!.time.getTime() + STEP - samples[window.from]!.time.getTime() >= 30 * MINUTE;
	if (window && long) {
		const from = samples[window.from]!.time;
		const until = new Date(Math.min(samples[window.until]!.time.getTime() + STEP, (times.darkUntil ?? end).getTime()));
		const peak = samples[window.peak]!;
		const why = windowWords(samples.slice(window.from, window.until + 1), times, from, until, basis);
		if (basis === 'forecast') {
			const inside = samples.slice(window.from, window.until + 1);
			const cloud = Math.max(...inside.map((s) => s.cloudPct ?? 0));
			why.push(cloud <= 10 ? 'The forecast is clear for all of it.' : `The forecast has up to ${Math.round(cloud)}% cloud in it.`);
		}
		if (samples.slice(window.from, window.until + 1).some((s) => s.core.aboveLand >= CORE_CLEARS)) why.push('The bright centre of the Milky Way is up for some of it.');
		best = { from, until, peak: peak.time, stars: peak.stars, why };
	}

	// The verdict: from the forecast when it covers the night, otherwise from how often this time of year is clear.
	// Moonlit only when the Moon really is up for nearly all the dark hours: a cloudy or town-lit night is not.
	const moonUp = darkSamples.filter((s) => s.moon.altitude > 0).length;
	const moonlit = !best && darkSamples.length > 0 && moonUp >= darkSamples.length * 0.8;
	const noWindow: NightReport['noWindow'] = best || over ? null : moonlit ? 'moon' : basis === 'forecast' && darkSamples.some((s) => s.grade === 'poor' || (s.cloudPct ?? 0) > 30) ? 'cloud' : 'glow';
	let verdict: NightReport['verdict'];
	const peakStars = best?.stars ? (best.stars[0] + best.stars[1]) / 2 : null;
	if (over) verdict = { answer: 'Over.', tone: 'plain', line: 'This night is over, or nearly. Pick another date.' };
	else if (basis === 'forecast') {
		const outlook = judge(times, forecast!.hours, now);
		if (!outlook.known) verdict = { answer: 'Not sure.', tone: 'plain', line: 'The forecast does not cover enough of this night to judge it.' };
		else {
			let kind = outlook.verdict;
			if (kind === 'worth-it' && ((peakStars !== null && peakStars < 0.3) || moonlit)) kind = 'maybe';
			verdict = {
				answer: { 'worth-it': 'Worth it.', maybe: 'Maybe.', skip: 'Skip it.' }[kind],
				tone: kind === 'worth-it' ? 'yes' : kind === 'maybe' ? 'maybe' : 'no',
				line:
					kind === 'skip'
						? best
							? `The forecast has too much cloud or rain for most of the night. Its clearest stretch is ${clock(best.from)} to ${clock(best.until)}.`
							: 'The forecast has too much cloud or rain in the dark hours.'
						: kind === 'maybe'
							? moonlit && outlook.verdict === 'worth-it'
								? 'The forecast is clear, but the Moon lights the sky for nearly all the dark hours.'
								: peakStars !== null && peakStars < 0.3 && outlook.verdict === 'worth-it'
								? 'The forecast is clear, but light from towns or the Moon washes out most stars.'
								: 'The forecast has some cloud: there may be gaps.'
							: 'The forecast is clear for long enough in the dark hours.'
			};
		}
	} else if (basis === 'typical') {
		const typical = darkSamples.map((s) => s.clearPct).filter((p): p is number => p !== null);
		const pct = typical.reduce((sum, p) => sum + p, 0) / typical.length;
		const tens = Math.round(pct / 10);
		const word = pct >= 60 ? { answer: 'Usually clear.', tone: 'yes' as Tone } : pct >= 35 ? { answer: 'Hit or miss.', tone: 'maybe' as Tone } : { answer: 'Usually cloudy.', tone: 'no' as Tone };
		verdict = {
			...word,
			...(moonlit && word.tone !== 'no' ? { answer: 'Moonlit.', tone: 'maybe' as Tone } : {}),
			line: `${forecastFrom ? 'Too far ahead for a forecast.' : 'No forecast could be loaded.'} At this time of year about ${tens} in 10 nights here are clear. This is the usual weather, not this night’s.${moonlit ? ' And the Moon lights the sky for nearly all the dark hours.' : ''}`
		};
	} else verdict = { answer: 'Not sure.', tone: 'plain', line: 'There is no forecast for this night, and no record of how often it is clear here.' };

	// The Milky Way's centre, while it is well clear of the land in a dark sky.
	const coreUp = darkSamples.filter((s) => s.core.aboveLand >= CORE_CLEARS);
	const core = coreUp.length
		? (() => {
				const top = coreUp.reduce((a, b) => (b.core.altitude > a.core.altitude ? b : a));
				return { from: coreUp[0]!.time, until: coreUp.at(-1)!.time, highest: top.core.altitude, toward: top.core.azimuth };
			})()
		: null;
	const nextCore = core ? null : nextCoreNight(at, date);

	const things = (() => {
		const span = best ?? (times.darkFrom && times.darkUntil ? { from: times.darkFrom, until: times.darkUntil } : null);
		if (!span) return [];
		return whatToSee(at, span).filter((thing) => thing.altitude - landToward(input.horizon, thing.azimuth) >= 3);
	})();

	return {
		date,
		now,
		at,
		over,
		times,
		samples,
		basis,
		forecastAsOf: forecastCovers ? forecast!.asOf : null,
		forecastFrom,
		verdict,
		best,
		noWindow,
		level,
		moments: moments(input, times, samples, best, core),
		sunset: sunView(input, times.sunset, true),
		sunrise: sunView(input, times.sunrise, false),
		core,
		nextCore,
		things
	};
}

/** The next night, after this one, with an hour of the Milky Way's centre well up in a dark, moonless sky. */
function nextCoreNight(at: GeoPoint, date: string): NightReport['nextCore'] {
	for (let i = 1; i <= 200; i++) {
		const next = addDays(date, i);
		const { darkFrom, darkUntil } = nightAt(at, next);
		if (!darkFrom || !darkUntil) continue;
		let from: Date | null = null;
		let until: Date | null = null;
		for (let t = darkFrom.getTime(); t <= darkUntil.getTime(); t += 15 * MINUTE) {
			const time = new Date(t);
			const good = starPlacer(at, time)(GALAXY_CENTRE.ra, GALAXY_CENTRE.dec).altitude > 18 && position('Moon', at, time).altitude < 0;
			if (good) {
				from ??= time;
				until = time;
			} else if (from) break;
		}
		if (from && until && until.getTime() - from.getTime() >= 60 * MINUTE) return { date: next, from, until };
	}
	return null;
}

function moments(input: SpotNight, times: Times, samples: Sample[], best: NightReport['best'], core: NightReport['core']): Moment[] {
	const { at, horizon } = input;
	const found: Moment[] = [];
	const add = (time: Date | null, kind: MomentKind, title: string, text: string) => {
		if (time) found.push({ time, kind, title, text });
	};
	const upAt = (body: BodyName, time: Date) => {
		const p = position(body, at, time);
		return p.altitude - landToward(horizon, p.azimuth) >= PLANET_CLEARS ? p : null;
	};
	const shining = (time: Date | null) =>
		time
			? (['Venus', 'Jupiter', 'Mercury', 'Mars', 'Saturn'] as const)
					.map((body) => ({ body, p: upAt(body, time) }))
					.filter(({ body, p }) => p && p.magnitude < (body === 'Mercury' ? 0.5 : 1.6))
					.map(({ body, p }) => `${body} in the ${compass(p!.azimuth)}`)
			: [];

	/** How the land changes a sunset or sunrise time, in words, when it changes it by two minutes or more. */
	const landTime = (time: Date, setting: boolean) => {
		const over = horizon ? sunOverLand(at, horizon, time, setting) : null;
		if (!over || Math.abs(over.getTime() - time.getTime()) < 2 * MINUTE) return '';
		return setting ? ` From here it is in view until about ${clock(over)}.` : ` From here it first shows about ${clock(over)}.`;
	};
	if (times.sunset) {
		const land = horizon ? landToward(horizon, apparentSun(at, times.sunset).azimuth) : 0;
		add(times.sunset, 'sunset', 'Sunset', `The Sun sets in the ${compass(apparentSun(at, times.sunset).azimuth)}${land >= 1 ? `, behind land about ${land.toFixed(0)}° high` : ''}.${landTime(times.sunset, true)}`);
	}
	const evening = shining(times.civilDusk);
	add(times.civilDusk, 'civil-dusk', 'Twilight', evening.length ? `The first lights come out: ${evening.join(', ')}.` : 'The brightest stars begin to come out.');
	add(times.nauticalDusk, 'nautical-dusk', 'The sky deepens', 'The constellations are out. A glow still lingers in the west.');
	const moonUpAtDark = times.darkFrom ? position('Moon', at, times.darkFrom).altitude > 0 : false;
	add(
		times.darkFrom,
		'dark',
		'Fully dark',
		moonUpAtDark ? 'Twilight is over, but the Moon is up and brightens the sky.' : 'Twilight is over. From now the faintest stars can show.'
	);
	if (times.moonrise) {
		const lit = position('Moon', at, times.moonrise).lit;
		add(times.moonrise, 'moonrise', 'Moonrise', `The Moon rises in the ${compass(position('Moon', at, times.moonrise).azimuth)}, ${percent(lit)} lit.${lit > 0.25 ? ' The faintest stars start to fade.' : ''}`);
	}
	if (times.moonset) add(times.moonset, 'moonset', 'Moonset', `The Moon sets in the ${compass(position('Moon', at, times.moonset).azimuth)}.`);

	for (const body of BRIGHT_PLANETS) {
		if (position(body, at, samples[0]?.time ?? new Date()).magnitude > 1.6) continue;
		const marks = crossings(samples, (s) => upAt(body, s.time) !== null);
		for (const { time, up } of marks) {
			const p = position(body, at, time);
			add(time, up ? 'planet-rise' : 'planet-set', up ? `${body} rises` : `${body} sets`, `${body} ${up ? 'climbs clear of the land' : 'sinks toward the land'} in the ${compass(p.azimuth)}.`);
		}
	}
	if (core) {
		const marks = crossings(samples, (s) => s.dark && s.core.aboveLand >= CORE_CLEARS);
		for (const { time, up } of marks) {
			add(
				time,
				up ? 'core-rise' : 'core-set',
				up ? 'The Milky Way’s heart' : 'The Milky Way’s heart sets',
				up
					? `The bright centre of the Milky Way stands clear of the land in the ${compass(core.toward)}, toward Sagittarius.`
					: 'The bright centre of the Milky Way sinks too low to see well.'
			);
		}
	}
	if (best) {
		add(best.from, 'best-from', 'Best stars begin', 'The best part of the night starts.');
		add(best.until, 'best-until', 'Best stars end', 'The best part of the night is over.');
	}
	const { start, end } = nightSpan(input.date);
	for (const event of sky.events(start, end, at)) {
		if (event.kind === 'meteor-shower') {
			const span = event.best;
			add(span.from, 'event', `${eventName(event)} meteors`, `The ${eventName(event)} meteor shower is at its best from now until ${clock(span.until)}. Under a perfect sky that is at most ${Math.round(event.mostPerHour)} an hour; most nights show far fewer.`);
		} else if (event.kind === 'lunar-eclipse' && event.seen) {
			add(event.seen.from, 'event', eventName(event), `${eventName(event)}, seen from here until ${clock(event.seen.until)}.`);
		}
	}
	const morning = shining(times.civilDawn);
	add(times.darkUntil, 'dawn', 'Dawn begins', 'The sky starts to brighten in the east. The faintest stars go first.');
	add(times.nauticalDawn, 'nautical-dawn', 'Morning twilight', 'The land’s outline shows against the sky.');
	add(times.civilDawn, 'civil-dawn', 'Colours in the east', morning.length ? `Still shining: ${morning.join(', ')}.` : 'Only the brightest stars are left.');
	if (times.sunrise) {
		const land = horizon ? landToward(horizon, apparentSun(at, times.sunrise).azimuth) : 0;
		add(times.sunrise, 'sunrise', 'Sunrise', `The Sun rises in the ${compass(apparentSun(at, times.sunrise).azimuth)}${land >= 1 ? `, behind land about ${land.toFixed(0)}° high` : ''}.${landTime(times.sunrise, false)}`);
	}
	return found.toSorted((a, b) => a.time.getTime() - b.time.getTime());
}

export type Stay = { fromSunset: boolean; untilSunrise: boolean };

/** The part of the night a person means to be out for: the dark hours, from sunset, until sunrise, or both. */
export function stayWindow({ times, best, now }: NightReport, { fromSunset, untilSunrise }: Stay): { from: Date; until: Date } | null {
	const start = fromSunset ? times.sunset : (times.darkFrom ?? best?.from ?? null);
	const until = untilSunrise ? times.sunrise : (times.darkUntil ?? best?.until ?? null);
	// A night under way is shown from now, to the nearest 10 minutes.
	const from = start && now > start ? new Date(Math.floor(now.getTime() / STEP) * STEP) : start;
	return from && until && from < until ? { from, until } : null;
}

/** The moments inside the stay. */
export const momentsWithin = (report: NightReport, stay: Stay) => {
	const window = stayWindow(report, stay);
	return window ? report.moments.filter(({ time }) => time >= window.from && time <= window.until) : [];
};
