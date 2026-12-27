import {
	AstroTime,
	Horizon,
	NextLocalSolarEclipse,
	NextLunarEclipse,
	NextMoonQuarter,
	SearchLocalSolarEclipse,
	SearchLunarEclipse,
	SearchMoonQuarter,
	SearchSunLongitude,
	SunPosition
} from 'astronomy-engine';
import type { EventRepository, GeoPoint, MeteorShower, SkyEngine, SkyEvent } from '../core/contracts.ts';
import { addDays, nightOf } from '../core/night.ts';
import { night, observerAt, position } from './engine.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const YEAR_2000 = Date.parse('2000-01-01T12:00:00Z');

export function createSkyEngine(repository: EventRepository): SkyEngine {
	return {
		night,
		position,
		phases: moonPhases,
		events: (from, to, at) =>
			[
				...moonPhases(from, to),
				...lunarEclipses(from, to, at),
				...solarEclipses(from, to, at),
				...repository.meteorShowers().flatMap((shower) => meteorPeaks(shower, from, to, at))
			].sort((a, b) => timeOf(a).getTime() - timeOf(b).getTime())
	};
}

export const timeOf = (event: SkyEvent): Date => (event.kind === 'moon-phase' ? event.time : event.peak);

function moonPhases(from: Date, to: Date): Extract<SkyEvent, { kind: 'moon-phase' }>[] {
	const names = ['new', 'first-quarter', 'full', 'last-quarter'] as const;
	const found: Extract<SkyEvent, { kind: 'moon-phase' }>[] = [];
	for (let q = SearchMoonQuarter(from); q.time.date < to; q = NextMoonQuarter(q)) {
		found.push({ kind: 'moon-phase', phase: names[q.quarter]!, time: q.time.date });
	}
	return found;
}

function lunarEclipses(from: Date, to: Date, at: GeoPoint): SkyEvent[] {
	const found: SkyEvent[] = [];
	for (let e = SearchLunarEclipse(from); e.peak.date < to; e = NextLunarEclipse(e.peak)) {
		if (e.peak.date < from) continue;
		const type = e.kind as 'penumbral' | 'partial' | 'total';
		// Half the length of the part people would look for. Penumbral eclipses only have the faint part.
		const halfLength = (type === 'penumbral' ? e.sd_penum : e.sd_partial) * MINUTE;
		const begins = new Date(e.peak.date.getTime() - halfLength);
		const ends = new Date(e.peak.date.getTime() + halfLength);
		const seen = whileUp('Moon', at, begins, ends);
		found.push({ kind: 'lunar-eclipse', type, begins, peak: e.peak.date, ends, visible: seen !== null, seen });
	}
	return found;
}

/** The part of a time span when a body is above the horizon, to the nearest minute. */
function whileUp(body: 'Sun' | 'Moon', at: GeoPoint, from: Date, until: Date) {
	let first: Date | null = null;
	let last: Date | null = null;
	for (let t = from.getTime(); t <= until.getTime(); t += MINUTE) {
		const time = new Date(t);
		if (position(body, at, time).altitude <= 0) continue;
		first ??= time;
		last = time;
	}
	if (last && position(body, at, until).altitude > 0) last = until;
	return first && last && last > first ? { from: first, until: last } : null;
}

/** Solar eclipses that touch this place. */
function solarEclipses(from: Date, to: Date, at: GeoPoint): SkyEvent[] {
	const observer = observerAt(at);
	const found: SkyEvent[] = [];
	for (
		let e = SearchLocalSolarEclipse(from, observer);
		e.peak.time.date < to;
		e = NextLocalSolarEclipse(e.peak.time, observer)
	) {
		if (e.peak.time.date < from) continue;
		const seen = whileUp('Sun', at, e.partial_begin.time.date, e.partial_end.time.date);
		found.push({
			kind: 'solar-eclipse',
			coveredPct: e.obscuration * 100,
			begins: e.partial_begin.time.date,
			peak: e.peak.time.date,
			ends: e.partial_end.time.date,
			visible: seen !== null,
			seen,
			eyeSafety: true
		});
	}
	return found;
}

/**
 * When Earth next reaches a point on its orbit, given for the year-2000 reference.
 *
 * Published shower peaks use that fixed reference, but the astronomy library measures from a
 * reference that drifts by 50.29 arcseconds a year. Skipping this correction puts peaks about
 * 9 hours early.
 *
 * The search window holds only one crossing. A year-long window can hold two when the date is a day or so away,
 * and the library may then return next year's, so the date is first estimated from the Sun's average speed.
 */
export function whenEarthReaches(solarLongitudeJ2000: number, from: Date): Date {
	const longitudeNear = (near: Date) => (solarLongitudeJ2000 + (50.29 / 3600) * ((near.getTime() - YEAR_2000) / (365.25 * DAY))) % 360;
	const ahead = (((longitudeNear(from) - SunPosition(from).elon) % 360) + 360) % 360;
	const guess = new Date(from.getTime() + (ahead / 360) * 365.2422 * DAY);
	// The Sun's speed changes by about 3% over the year, which moves the date at most about 2 days from the guess.
	const start = new Date(Math.max(from.getTime(), guess.getTime() - 5 * DAY));
	const found = SearchSunLongitude(longitudeNear(guess), start, 10)?.date;
	if (!found) throw new Error(`No date found for solar longitude ${solarLongitudeJ2000}`);
	return found;
}

function meteorPeaks(shower: MeteorShower, from: Date, to: Date, at: GeoPoint): SkyEvent[] {
	const found: SkyEvent[] = [];
	let peak = whenEarthReaches(shower.peakSolarLongitudeJ2000, from);
	while (peak < to) {
		if (peak >= from) found.push({ kind: 'meteor-shower', showerId: shower.id, peak, ...bestNight(shower, peak, at) });
		peak = whenEarthReaches(shower.peakSolarLongitudeJ2000, new Date(peak.getTime() + 300 * DAY));
	}
	return found;
}

/** The night whose best viewing moment falls closest to the peak. */
export function bestNight(shower: Pick<MeteorShower, 'radiant' | 'hourlyRate' | 'fadesPerDegree'>, peak: Date, at: GeoPoint) {
	const options = [-1, 0, 1].flatMap((offset) => {
		const date = addDays(nightOf(peak), offset);
		const best = bestHours(shower, peak, date, at);
		return best ? [{ bestNight: date, ...best }] : [];
	});
	const distance = (option: { time: Date }) => Math.abs(option.time.getTime() - peak.getTime());
	const closest = options.toSorted((a, b) => distance(a) - distance(b))[0];
	if (!closest) throw new Error('No dark hours near the peak');
	const { time: _, ...result } = closest;
	return result;
}

/**
 * How much of a meteor shower is left under moonlight, from 1 (no Moon) to about 0.17 (full Moon).
 * A rule of thumb, not a measurement. A full Moon hides stars and meteors about two magnitudes
 * brighter than the faintest seen in a dark sky, and showers lose roughly half per magnitude.
 */
export const leftByMoonlight = (lit: number, isUp: boolean) => (isUp ? 1 / (1 + 5 * lit * lit) : 1);

/**
 * How much of the peak rate is left at another time. Some showers fade in hours, so a peak during the
 * day in India can leave little for either night.
 */
export const leftAwayFromPeak = (peak: Date, time: Date, fadesPerDegree = 0) =>
	10 ** ((-fadesPerDegree * Math.abs(time.getTime() - peak.getTime())) / (365.25 * DAY / 360));

/** When one night's darkness shows the most meteors. The published rate assumes a radiant straight overhead. */
function bestHours(
	{ radiant, hourlyRate, fadesPerDegree }: Pick<MeteorShower, 'radiant' | 'hourlyRate' | 'fadesPerDegree'>,
	peak: Date,
	date: string,
	at: GeoPoint
) {
	const { darkFrom, darkUntil } = night(at, date);
	if (!darkFrom || !darkUntil) return null;
	const observer = observerAt(at);
	const moments: { time: Date; radiantAltitude: number; moonLit: number; moonUp: boolean; mostPerHour: number }[] = [];
	for (let t = darkFrom.getTime(); t <= darkUntil.getTime(); t += 10 * MINUTE) {
		const time = new Date(t);
		const { altitude } = Horizon(new AstroTime(time), observer, radiant.ra / 15, radiant.dec);
		const moon = position('Moon', at, time);
		const moonUp = moon.altitude > 0;
		const reach = Math.max(0, Math.sin((altitude * Math.PI) / 180));
		moments.push({
			time,
			radiantAltitude: altitude,
			moonLit: moon.lit,
			moonUp,
			mostPerHour: hourlyRate * reach * leftByMoonlight(moon.lit, moonUp) * leftAwayFromPeak(peak, time, fadesPerDegree)
		});
	}
	const top = moments.reduce((a, b) => (b.mostPerHour > a.mostPerHour ? b : a));
	// The unbroken stretch around the top moment that stays at least 60% as good.
	const good = (i: number) => i in moments && moments[i]!.mostPerHour >= 0.6 * top.mostPerHour;
	let first = moments.indexOf(top);
	let last = first;
	while (good(first - 1)) first--;
	while (good(last + 1)) last++;
	return { ...top, best: { from: moments[first]!.time, until: moments[last]!.time } };
}
