import { meteorShowers } from '#content/meteor-showers.ts';
import type { GeoPoint, SkyEvent } from '../core/contracts.ts';
import { addDays, indiaDate, nightOf, nightSpan } from '../core/night.ts';
import { night, position } from '../sky/engine.ts';
import { createSkyEngine, timeOf } from '../sky/events.ts';
import { starPlacer } from '../sky/stars.ts';
import { rateEvent, type RatedEvent, type Rating } from '../verdict/event-rating.ts';
import { clearPct, type ClearNights } from './clear-nights.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const engine = createSkyEngine({ meteorShowers: () => meteorShowers });

export type MoonPhase = Extract<SkyEvent, { kind: 'moon-phase' }>;
export type Entry = {
	id: string;
	event: RatedEvent;
	rating: Rating;
	/** When to look. For events that cannot be seen here, when they happen. */
	from: Date;
	until: Date;
	clearPct: number | null;
};
export type MoonDay = { date: string; lit: number; growing: boolean; over: boolean };
export type Month = { id: string; moons: MoonDay[]; phases: MoonPhase[]; entries: Entry[] };

const isRated = (event: SkyEvent): event is RatedEvent => event.kind !== 'moon-phase';

/** Every shower and eclipse in the next 12 months that is not already over, in order. */
export function yearAhead(at: GeoPoint, now: Date, records: ClearNights | null): Entry[] {
	const end = now.getTime() + 365 * DAY;
	// Start early: a shower can peak this morning and still be best tonight.
	return engine
		.events(new Date(now.getTime() - 2 * DAY), new Date(end + 2 * DAY), at)
		.filter(isRated)
		.map((event): Entry => {
			const span = event.kind === 'meteor-shower' ? event.best : (event.seen ?? { from: event.begins, until: event.ends });
			const clear = clearPct(records, at, span.from);
			const name = event.kind === 'meteor-shower' ? event.showerId : event.kind;
			return { id: `${name}-${indiaDate(timeOf(event))}`, event, rating: rateEvent(event, clear), ...span, clearPct: clear };
		})
		.filter(({ from, until }) => until > now && from.getTime() < end)
		.toSorted((a, b) => a.from.getTime() - b.from.getTime());
}

export const isShower = (entry: Entry) => entry.event.kind === 'meteor-shower';

/** The first event worth planning for, or else the first that might be. */
export const nextGood = (entries: Entry[]): Entry | null =>
	entries.find(({ rating }) => rating === 'worth-it') ?? entries.find(({ rating }) => rating === 'maybe') ?? null;

export const moonPhases = engine.phases;

/** The next 12 months, each with its nightly Moon and its events. */
export function months(entries: Entry[], now: Date): Month[] {
	const today = indiaDate(now);
	const first = today.slice(0, 7);
	const last = `${Number(first.slice(0, 4)) + 1}${first.slice(4)}`;
	const ids: string[] = [];
	for (let date = `${first}-15`; date.slice(0, 7) <= last; date = `${addDays(date, 31).slice(0, 7)}-15`) ids.push(date.slice(0, 7));

	const phases = moonPhases(new Date(now.getTime() - DAY), nightSpan(`${last}-28`).end);
	return ids
		.map((id): Month => {
			const moons: MoonDay[] = [];
			for (let date = `${id}-01`; date.startsWith(id); date = addDays(date, 1)) {
				const evening = new Date(nightSpan(date).start.getTime() + 9 * HOUR);
				const lit = litAt(evening);
				moons.push({ date, lit, growing: litAt(new Date(evening.getTime() + HOUR)) > lit, over: date < today });
			}
			return {
				id,
				moons,
				phases: phases.filter(({ time }) => indiaDate(time).startsWith(id) && indiaDate(time) >= today),
				entries: entries.filter(({ from }) => indiaDate(from).startsWith(id))
			};
		})
		.filter(({ id, entries }) => id < last || entries.length > 0);
}

const centreOfIndia = { lat: 22, lon: 79 };
export const litAt = (time: Date) => position('Moon', centreOfIndia, time).lit;

// The middle of our galaxy, where the Milky Way looks brightest. Year-2000 coordinates, in degrees.
const GALAXY_CENTRE = { ra: 266.42, dec: -29.01 };

/** The next night with an hour or more when the bright part of the Milky Way is well up, in full darkness with no Moon. */
export function nextMilkyWay(at: GeoPoint, now: Date): { date: string; from: Date; until: Date } | null {
	for (let i = 0; i < 366; i++) {
		const date = addDays(nightOf(now), i);
		const { darkFrom, darkUntil } = night(at, date);
		if (!darkFrom || !darkUntil) continue;
		let from: Date | null = null;
		let until: Date | null = null;
		for (let t = Math.max(darkFrom.getTime(), now.getTime()); t <= darkUntil.getTime(); t += HOUR / 4) {
			const time = new Date(t);
			const isGood =
				starPlacer(at, time)(GALAXY_CENTRE.ra, GALAXY_CENTRE.dec).altitude > 18 && position('Moon', at, time).altitude < 0;
			if (isGood) {
				from ??= time;
				until = time;
			} else if (from) break;
		}
		if (from && until && until.getTime() - from.getTime() >= HOUR) return { date, from, until };
	}
	return null;
}
