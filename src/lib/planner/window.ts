import type { Span } from '../verdict/verdict.ts';
import { PLAN_RULES } from './rules.ts';

// Step 9: hours of the night, and the best unbroken stretch of them (docs/PLANNING_ENGINE.md, section 11).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Part of one forecast hour. Forecasts start on the hour, so slots do too, cut to the night's edges. */
export type Slot = Span & { hourStart: Date };

/** The hours of a span, each cut to it. Pieces shorter than a quarter of an hour are left out, as on Tonight. */
export function hourSlots({ from, until }: Span): Slot[] {
	const slots: Slot[] = [];
	for (let start = Math.floor(from.getTime() / HOUR) * HOUR; start < until.getTime(); start += HOUR) {
		const piece = { from: new Date(Math.max(start, from.getTime())), until: new Date(Math.min(start + HOUR, until.getTime())), hourStart: new Date(start) };
		if (piece.until.getTime() - piece.from.getTime() >= PLAN_RULES.window.shortestHour * MINUTE) slots.push(piece);
	}
	return slots;
}

/** Where two spans overlap, or null. */
export function overlap(a: Span, b: Span): Span | null {
	const from = a.from > b.from ? a.from : b.from;
	const until = a.until < b.until ? a.until : b.until;
	return from < until ? { from, until } : null;
}

/** The longest unbroken run of accepted slots, or the earliest of equals. */
export function longestRun<T extends Slot>(slots: T[], accept: (slot: T) => boolean): T[] {
	let best: T[] = [];
	let run: T[] = [];
	for (const slot of slots) {
		const follows = run.length > 0 && run.at(-1)!.until.getTime() === slot.from.getTime();
		run = accept(slot) ? (follows ? [...run, slot] : [slot]) : [];
		if (minutesOf(run) > minutesOf(best)) best = run;
	}
	return best;
}

export const minutesOf = (run: Span[]) => (run.length ? (run.at(-1)!.until.getTime() - run[0]!.from.getTime()) / MINUTE : 0);

/** Rounded to 5 minutes: earlier for leaving, later for getting home, otherwise to the nearest. */
export function rounded(time: Date, way: 'down' | 'up' | 'nearest' = 'nearest'): Date {
	const step = PLAN_RULES.window.roundTo * MINUTE;
	const round = way === 'down' ? Math.floor : way === 'up' ? Math.ceil : Math.round;
	return new Date(round(time.getTime() / step) * step);
}
