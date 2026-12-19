import starRows from '#content/stars.json' with { type: 'json' };
import { sights } from '#content/sights.ts';
import type { BodyName, GeoPoint, Night } from '../core/contracts.ts';
import { position } from '../sky/engine.ts';
import { starPlacer, type Direction } from '../sky/stars.ts';
import { lateAfter, viewingHours, type Span } from '../verdict/verdict.ts';

const MINUTE = 60_000;

export type Star = { id: number; ra: number; dec: number; magnitude: number; colour: number };
export const stars: Star[] = (starRows as number[][]).map(([id, ra, dec, magnitude, colour]) => ({
	id: id!,
	ra: ra!,
	dec: dec!,
	magnitude: magnitude!,
	colour: colour!
}));
export const starById = new Map(stars.map((star) => [star.id, star]));

export const planets = ['Venus', 'Jupiter', 'Saturn', 'Mars', 'Mercury'] as const satisfies BodyName[];

export type ThingToSee = Direction & {
	id: string;
	name: string;
	what: string;
	find: string;
	/** The best moment to look, inside the suggested hours. */
	time: Date;
};

const planetWords: Record<(typeof planets)[number], { what: string; find: string }> = {
	Venus: {
		what: 'The brightest planet. It outshines every star.',
		find: 'Look for a brilliant white light that does not twinkle.'
	},
	Jupiter: {
		what: 'The largest planet. Steady binoculars can show its four biggest moons.',
		find: 'Look for a very bright, steady, cream-coloured light.'
	},
	Saturn: {
		what: 'The ringed planet. You can see it without help, but the rings need a telescope.',
		find: 'Look for a steady, slightly golden light that does not twinkle.'
	},
	Mars: { what: 'The red planet.', find: 'Look for a steady light with an orange-red tint.' },
	Mercury: {
		what: 'The smallest planet, and the hardest to catch. It is only ever seen near sunset or sunrise.',
		find: 'Look low, where the sky is still glowing.'
	}
};

/** The hours to suggest things for: the best hours if known, otherwise the evening. */
export function eveningOf(night: Night, best: Span | null, now: Date): Span | null {
	const viewing = best ?? viewingHours(night);
	if (!viewing) return null;
	const from = new Date(Math.max(viewing.from.getTime(), now.getTime()));
	// Usually until 1 am. Later if that is when the sky clears, or if it is already late.
	const late = new Date(Math.max(lateAfter(night.date).getTime(), from.getTime() + 2 * 60 * MINUTE));
	const until = late < viewing.until ? late : viewing.until;
	return from < until ? { from, until } : null;
}

/** Three to five things to look for, easiest first. */
export function whatToSee(at: GeoPoint, hours: Span): ThingToSee[] {
	const moments: Date[] = [];
	for (let t = hours.from.getTime(); t <= hours.until.getTime(); t += 15 * MINUTE) moments.push(new Date(t));

	const found: (ThingToSee & { order: number })[] = [];

	const moon = highest(moments, (time) => position('Moon', at, time));
	if (moon.altitude > 8 && moon.lit > 0.03) {
		found.push({ id: 'Moon', name: 'The Moon', ...moonWords(moon.lit), ...pick(moon), order: 0 });
	}
	for (const planet of planets) {
		const best = highest(moments, (time) => position(planet, at, time));
		if (best.altitude > 10 && best.magnitude < 1.6) {
			found.push({ id: planet, name: planet, ...planetWords[planet], ...pick(best), order: 1 + (best.magnitude + 5) / 10 });
		}
	}
	const placers = moments.map((time) => ({ time, place: starPlacer(at, time) }));
	for (const sight of sights) {
		const anchor = starById.get(sight.anchor)!;
		// Every star of a pattern should clear rooftops, not only its anchor.
		const members = [...new Set([sight.anchor, ...sight.lines.flat()])].map((id) => starById.get(id)!);
		const best = placers
			.map(({ time, place }) => ({
				time,
				...place(anchor.ra, anchor.dec),
				lowest: Math.min(...members.map((star) => place(star.ra, star.dec).altitude))
			}))
			.reduce((a, b) => (b.lowest > a.lowest ? b : a));
		if (best.lowest > 8) {
			found.push({ id: sight.id, name: sight.name, what: sight.what, find: sight.find, ...pick(best), order: 2 + sight.rank });
		}
	}
	return found
		.toSorted((a, b) => a.order - b.order)
		.slice(0, 5)
		.map(({ order: _, ...thing }) => thing);
}

/** When a planet can be seen during the night, or null if it cannot. */
export function planetHours(planet: BodyName, at: GeoPoint, night: Night): Span | null {
	const viewing = viewingHours(night);
	if (!viewing) return null;
	let from: Date | null = null;
	let until: Date | null = null;
	// Starts a little earlier than other viewing, because Venus and Mercury are twilight objects.
	const end = viewing.until.getTime() + 25 * MINUTE;
	for (let t = viewing.from.getTime() - 15 * MINUTE; t <= end; t += 10 * MINUTE) {
		const time = new Date(t);
		if (position(planet, at, time).altitude < 7) continue;
		from ??= time;
		until = time;
	}
	return from && until && until > from ? { from, until } : null;
}

function highest<T extends Direction>(moments: Date[], look: (time: Date) => T): T & { time: Date } {
	return moments.map((time) => ({ ...look(time), time })).reduce((a, b) => (b.altitude > a.altitude ? b : a));
}

const pick = ({ time, altitude, azimuth }: ThingToSee | (Direction & { time: Date })) => ({ time, altitude, azimuth });

function moonWords(lit: number) {
	if (lit > 0.97) return { what: 'A full Moon, or very nearly.', find: 'You cannot miss it.' };
	return {
		what:
			lit > 0.4
				? 'Look along the line between light and dark, where shadows make the craters stand out.'
				: 'A thin Moon. You may also see a faint glow on its dark side, which is sunlight reflected from Earth.',
		find: 'You cannot miss it.'
	};
}
