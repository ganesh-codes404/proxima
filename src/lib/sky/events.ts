import {
	AstroTime,
	Horizon,
	NextLocalSolarEclipse,
	NextLunarEclipse,
	NextMoonQuarter,
	SearchLocalSolarEclipse,
	SearchLunarEclipse,
	SearchMoonQuarter,
	SearchSunLongitude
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

function moonPhases(from: Date, to: Date): SkyEvent[] {
	const names = ['new', 'first-quarter', 'full', 'last-quarter'] as const;
	const found: SkyEvent[] = [];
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
		const visible = [-halfLength, 0, halfLength].some(
			(offset) => position('Moon', at, new Date(e.peak.date.getTime() + offset)).altitude > 0
		);
		found.push({ kind: 'lunar-eclipse', type, peak: e.peak.date, visible });
	}
	return found;
}

/** Solar eclipses that touch this place. `coveredPct` is at the deepest point, even if the Sun is down then. */
function solarEclipses(from: Date, to: Date, at: GeoPoint): SkyEvent[] {
	const observer = observerAt(at);
	const found: SkyEvent[] = [];
	for (
		let e = SearchLocalSolarEclipse(from, observer);
		e.peak.time.date < to;
		e = NextLocalSolarEclipse(e.peak.time, observer)
	) {
		if (e.peak.time.date < from) continue;
		found.push({
			kind: 'solar-eclipse',
			coveredPct: e.obscuration * 100,
			peak: e.peak.time.date,
			visible: [e.partial_begin, e.peak, e.partial_end].some((phase) => phase.altitude > 0),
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
 */
export function whenEarthReaches(solarLongitudeJ2000: number, from: Date): Date {
	const search = (start: Date, near: Date, days: number) => {
		const years = (near.getTime() - YEAR_2000) / (365.25 * DAY);
		const longitude = (solarLongitudeJ2000 + (50.29 / 3600) * years) % 360;
		return SearchSunLongitude(longitude, start, days)?.date;
	};
	const rough = search(from, from, 367);
	// The drift changes slightly within the year, so search again close to the answer.
	const exact = rough && search(new Date(rough.getTime() - 2 * DAY), rough, 4);
	if (!exact) throw new Error(`No date found for solar longitude ${solarLongitudeJ2000}`);
	return exact;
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
export function bestNight(shower: Pick<MeteorShower, 'radiant'>, peak: Date, at: GeoPoint) {
	const options = [-1, 0, 1].flatMap((offset) => {
		const date = addDays(nightOf(peak), offset);
		const best = highestInDarkness(shower.radiant, date, at);
		return best ? [{ date, ...best }] : [];
	});
	const distance = (option: { time: Date }) => Math.abs(option.time.getTime() - peak.getTime());
	const closest = options.toSorted((a, b) => distance(a) - distance(b))[0];
	if (!closest) throw new Error('No dark hours near the peak');
	return {
		bestNight: closest.date,
		moonLit: position('Moon', at, closest.time).lit,
		radiantAltitude: closest.altitude
	};
}

function highestInDarkness(radiant: MeteorShower['radiant'], date: string, at: GeoPoint) {
	const { darkFrom, darkUntil } = night(at, date);
	if (!darkFrom || !darkUntil) return null;
	const observer = observerAt(at);
	let best = { time: darkFrom, altitude: -90 };
	for (let t = darkFrom.getTime(); t <= darkUntil.getTime(); t += 10 * MINUTE) {
		const time = new Date(t);
		const { altitude } = Horizon(new AstroTime(time), observer, radiant.ra / 15, radiant.dec);
		if (altitude > best.altitude) best = { time, altitude };
	}
	return best;
}
