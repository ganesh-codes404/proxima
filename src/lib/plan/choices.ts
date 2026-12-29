import { meteorShowers } from '#content/meteor-showers.ts';
import type { GeoPoint, Mode, Region } from '../core/contracts.ts';
import { addDays, isDate, nightOf } from '../core/night.ts';
import { plannableEvents, type PlannableEvent } from '../planner/events.ts';
import { PLAN_RULES } from '../planner/rules.ts';
import type { Goal, PlanRequest } from '../planner/types.ts';

// What a person chooses on the Plan screen, and the planner's request made from it. The choices travel in the part
// of the address after "#", which browsers never send to a server, so the starting neighbourhood stays on the device.

export type When = 'tonight' | 'tomorrow' | 'weekend' | 'week' | 'dates';
export type Priority = 'mix' | 'darkest' | 'shorter';
export type Overnight = PlanRequest['overnight'];
export const PLAIN_GOALS = ['any', 'milky-way', 'moon-and-planets'] as const;

export type Choices = {
	/** A starting neighbourhood of the region, or null until one is chosen. */
	origin: string | null;
	when: When;
	/** Evening dates, used when `when` is 'dates'. */
	from: string | null;
	to: string | null;
	mode: Mode;
	/** Minutes on clear roads. */
	longest: number;
	/** One of PLAIN_GOALS, or an event's id. */
	goal: string;
	overnight: Overnight;
	priority: Priority;
	/** A spot of the person's own to plan for, inside the region's map area, to about 100 m. */
	spot: GeoPoint | null;
};

/** The longest trip for the last band of time, which has no end of its own. Trips this long need a confirmed stay. */
export const LONGEST_STAY = 360;
/** How far ahead dates can be chosen. Beyond 9 days the planner uses typical weather, labelled as such. */
export const FURTHEST_DAYS = 365;

export const defaults = (region: Region): Choices => ({
	origin: null,
	when: 'weekend',
	from: null,
	to: null,
	mode: region.modes[0]!,
	longest: 180,
	goal: 'any',
	overnight: 'either',
	priority: 'mix',
	spot: null
});

/** The longest trips a person can choose: where each band of time ends. */
export const longestChoices = (region: Region): number[] => region.zones.map(({ toMinutes }) => toMinutes ?? LONGEST_STAY);

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The evenings a choice covers, or null when chosen dates are missing or wrong. */
export function nightsFor({ when, from, to }: Pick<Choices, 'when' | 'from' | 'to'>, now: Date): { from: string; to: string } | null {
	const tonight = nightOf(now);
	switch (when) {
		case 'tonight':
			return { from: tonight, to: tonight };
		case 'tomorrow': {
			const tomorrow = addDays(tonight, 1);
			return { from: tomorrow, to: tomorrow };
		}
		case 'weekend': {
			// Friday and Saturday evenings, the nights before a day off. On a Saturday, only tonight is left.
			const day = weekday(tonight);
			if (day === 6) return { from: tonight, to: tonight };
			const friday = addDays(tonight, (5 - day + 7) % 7);
			return { from: friday, to: addDays(friday, 1) };
		}
		case 'week':
			return { from: tonight, to: addDays(tonight, 6) };
		case 'dates': {
			if (!isDate(from) || !isDate(to) || from < tonight || to < from) return null;
			if (to > addDays(from, PLAN_RULES.request.longestNights - 1) || from > addDays(tonight, FURTHEST_DAYS)) return null;
			return { from, to };
		}
	}
}

/** Events within the dates that a trip can be planned around: meteor showers and eclipses of the Moon. */
export const eventsWithin = (nights: { from: string; to: string }, region: Region): PlannableEvent[] =>
	plannableEvents(nights.from, nights.to, region.reference, meteorShowers);

const goalOf = (goal: string): Goal => ((PLAIN_GOALS as readonly string[]).includes(goal) ? (goal as Goal) : { eventId: goal });

/** The planner's request, or null until a starting point and good dates are chosen. */
export function requestFor(choices: Choices, region: Region, now: Date): PlanRequest | null {
	const nights = nightsFor(choices, now);
	if (!nights || !choices.origin) return null;
	const weights = choices.priority === 'mix' ? {} : { weights: PLAN_RULES.rank.presets[choices.priority] };
	return {
		regionId: region.id,
		originId: choices.origin,
		mode: choices.mode,
		timeline: nights,
		maxMinutes: choices.longest,
		goal: goalOf(choices.goal),
		overnight: choices.overnight,
		...weights,
		now
	};
}

const WHEN: When[] = ['tonight', 'tomorrow', 'weekend', 'week', 'dates'];
const PRIORITIES: Priority[] = ['mix', 'darkest', 'shorter'];
const OVERNIGHT: Overnight[] = ['either', 'yes', 'no'];
const EVENT_ID = /^(meteor-shower:[a-z0-9-]+:\d{4}-\d{2}-\d{2}|lunar-eclipse:\d{4}-\d{2}-\d{2})$/;

/** The choices as the part of an address after "#". */
export function toHash(choices: Choices): string {
	const parts = new URLSearchParams();
	if (choices.origin) parts.set('start', choices.origin);
	parts.set('when', choices.when);
	if (choices.when === 'dates' && choices.from && choices.to) {
		parts.set('from', choices.from);
		parts.set('to', choices.to);
	}
	parts.set('by', choices.mode);
	parts.set('longest', String(choices.longest));
	parts.set('see', choices.goal);
	parts.set('stay', choices.overnight);
	parts.set('matters', choices.priority);
	if (choices.spot) parts.set('spot', `${choices.spot.lat},${choices.spot.lon}`);
	return parts.toString();
}

/** Choices read back from an address, keeping only values that make sense for this region. Anything else is dropped. */
export function fromHash(hash: string, region: Region): Partial<Choices> {
	const parts = new URLSearchParams(hash.replace(/^#/, ''));
	const read = <T extends string>(key: string, allowed: readonly T[]) => {
		const value = parts.get(key);
		return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
	};
	const found: Partial<Choices> = {};
	const start = read('start', region.origins.map(({ id }) => id));
	const when = read('when', WHEN);
	const mode = read('by', region.modes);
	const longest = read('longest', longestChoices(region).map(String));
	const goal = parts.get('see');
	const overnight = read('stay', OVERNIGHT);
	const priority = read('matters', PRIORITIES);
	if (start) found.origin = start;
	if (when) found.when = when;
	if (when === 'dates' && isDate(parts.get('from')) && isDate(parts.get('to'))) {
		found.from = parts.get('from');
		found.to = parts.get('to');
	}
	if (mode) found.mode = mode;
	if (longest) found.longest = Number(longest);
	if (goal && ((PLAIN_GOALS as readonly string[]).includes(goal) || EVENT_ID.test(goal))) found.goal = goal;
	if (overnight) found.overnight = overnight;
	if (priority) found.priority = priority;
	const spot = readSpot(parts.get('spot') ?? '', region);
	if (spot) found.spot = spot;
	return found;
}

/** Degrees to 3 decimal places, about 100 m: as precise as a spot needs to be, and no more. */
const spotDegrees = (degrees: number) => Math.round(degrees * 1000) / 1000 + 0;

/**
 * A spot from text such as "17.123, 78.456", as maps apps copy a position: latitude, then longitude, in decimal
 * degrees. Null unless it is inside the region's map area, where Cosmos has travel times and darkness.
 */
export function readSpot(text: string, region: Region): GeoPoint | null {
	const match = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
	if (!match || !region.mapBox) return null;
	const at = { lat: spotDegrees(Number(match[1])), lon: spotDegrees(Number(match[2])) };
	const { west, south, east, north } = region.mapBox;
	return at.lat > south && at.lat < north && at.lon > west && at.lon < east ? at : null;
}

const SPOT_KEY = 'cosmos:spot';

/** Remembers the person's own spot on this device only, so it is there next time. */
export function rememberSpot(regionId: string, spot: GeoPoint | null, storage: Storage = localStorage) {
	try {
		if (spot) storage.setItem(SPOT_KEY, JSON.stringify({ regionId, ...spot }));
		else storage.removeItem(SPOT_KEY);
	} catch {
		// Private browsing can refuse storage. The spot then lasts until the page closes.
	}
}

export function rememberedSpot(region: Region, storage: Storage = localStorage): GeoPoint | null {
	try {
		const kept = JSON.parse(storage.getItem(SPOT_KEY) ?? 'null') as { regionId?: unknown; lat?: unknown; lon?: unknown } | null;
		return kept?.regionId === region.id ? readSpot(`${kept.lat},${kept.lon}`, region) : null;
	} catch {
		return null;
	}
}

const KEY = 'cosmos:start';

/** Remembers the starting neighbourhood on this device. Never a person's own coordinates. */
export function rememberStart(regionId: string, originId: string, storage: Storage = localStorage) {
	try {
		storage.setItem(KEY, JSON.stringify({ regionId, originId }));
	} catch {
		// Private browsing can refuse storage. The choice then lasts until the page closes.
	}
}

export function rememberedStart(region: Region, storage: Storage = localStorage): string | null {
	try {
		const kept = JSON.parse(storage.getItem(KEY) ?? 'null') as { regionId?: unknown; originId?: unknown } | null;
		return kept?.regionId === region.id && region.origins.some(({ id }) => id === kept.originId) ? (kept.originId as string) : null;
	} catch {
		return null;
	}
}
