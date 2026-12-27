import type { Destination, Fact, Mode } from '../core/contracts.ts';
import { nightSpan } from '../core/night.ts';
import type { Span } from '../verdict/verdict.ts';
import { PLAN_RULES } from './rules.ts';
import type { Factor, RouteClosure, Trip } from './types.ts';
import { phrases, sentences } from './words.ts';

// Getting there and being allowed in (docs/PLANNING_ENGINE.md, sections 6 and 9).

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const { travel: RULES } = PLAN_RULES;

/** A time of day, HH:MM in India, on the day `date` names. */
export function atIndiaTime(date: string, time: string): Date {
	const [hours, minutes] = time.split(':').map(Number) as [number, number];
	// nightSpan starts at noon in India, so step back 12 hours to midnight.
	return new Date(nightSpan(date).start.getTime() + ((hours - 12) * 60 + minutes) * MINUTE);
}

/** When visitors may be there on this night, or null when the hours are not confirmed. */
export function accessSpan(hours: Fact<{ from: string; until: string }>, date: string): Span | null {
	if (hours.value === null) return null;
	const from = atIndiaTime(date, hours.value.from);
	let until = atIndiaTime(date, hours.value.until);
	if (until <= from) until = new Date(until.getTime() + DAY);
	return { from, until };
}

/** Closed for that night's month, as far as is confirmed. */
export const closedThatNight = ({ closedMonths }: Destination, date: string) =>
	closedMonths.value !== null && closedMonths.value.includes(Number(date.slice(5, 7)));

/** Falls in a straight line from 1 for no travel to `atLimit` at the person's limit. Unknowns lower the low end. */
export function travelFactor(destination: Destination, trip: Trip, maxMinutes: number, mode: Mode): Factor {
	const value = 1 - (1 - RULES.atLimit) * Math.min(1, trip.minutes / maxMinutes);
	const unknowns = [destination.road.value === null, destination.parking.value === null].filter(Boolean).length;
	return {
		name: 'travel',
		range: [Math.max(0, value - unknowns * RULES.unknownCosts), value],
		known: 'modelled',
		source: 'Valhalla, with OpenStreetMap data, on clear roads',
		sentence: sentences.travel(trip.minutes, mode),
		details: [`${trip.km.toFixed(0)} km, ${trip.minutes.toFixed(0)} minutes on clear roads, ${trip.cityKm.toFixed(0)} km of it inside the city.`]
	};
}

export const travelLimitations = (destination: Destination) => [
	...(destination.road.value === null ? [phrases.roadUnknown] : []),
	...(destination.parking.value === null ? [phrases.parkingUnknown] : [])
];

/** Minutes for evening traffic in the city when leaving at this time (decision D10). Zero outside rush hours. */
export function rushAllowance(trip: Trip, leave: Date): number {
	const india = new Date(leave.getTime() + 5.5 * 60 * MINUTE);
	const weekday = india.getUTCDay() >= 1 && india.getUTCDay() <= 5;
	const time = india.toISOString().slice(11, 16);
	const busy = (!RULES.rush.weekdaysOnly || weekday) && time >= RULES.rush.from && time < RULES.rush.until;
	return busy ? Math.round(trip.cityKm * RULES.rush.extraMinutesPerKm) : 0;
}

/** When to leave to arrive by `arrive`, and the rush-hour allowance included. */
export function leaveFor(trip: Trip, arrive: Date): { leave: Date; allowance: number } {
	const clearRoads = new Date(arrive.getTime() - trip.minutes * MINUTE);
	const allowance = rushAllowance(trip, clearRoads);
	return { leave: new Date(clearRoads.getTime() - allowance * MINUTE), allowance };
}

/** When a closure applies around one night: its stretches from the evening before to the morning after. */
function closedSpans({ from, until }: RouteClosure, date: string): Span[] {
	return [-1, 0, 1].map((offset) => {
		const day = new Date(nightSpan(date).start.getTime() + offset * DAY).toISOString().slice(0, 10);
		const start = atIndiaTime(day, from);
		let end = atIndiaTime(day, until);
		if (end <= start) end = new Date(end.getTime() + DAY);
		return { from: start, until: end };
	});
}

/** The first closure, with its stretch, that any of these journeys would run into. */
export function closureMet(trip: Trip, date: string, journeys: Span[]): { closure: RouteClosure; span: Span } | null {
	for (const closure of trip.closures) {
		for (const span of closedSpans(closure, date)) {
			if (journeys.some((journey) => journey.from < span.until && journey.until > span.from)) return { closure, span };
		}
	}
	return null;
}
