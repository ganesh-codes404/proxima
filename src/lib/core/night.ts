// A "night" runs from noon to noon, India time, and is named after its evening.
// At 1 am on 20 December, the night is still 19 December.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const INDIA_OFFSET = 5.5 * HOUR; // India has one time zone and no daylight saving

/** The calendar date in India, YYYY-MM-DD. */
export function indiaDate(time: Date): string {
	return new Date(time.getTime() + INDIA_OFFSET).toISOString().slice(0, 10);
}

/** The name of the night that contains this moment. */
export function nightOf(time: Date): string {
	return indiaDate(new Date(time.getTime() - 12 * HOUR));
}

/** The noon-to-noon span of a night. */
export function nightSpan(date: string): { start: Date; end: Date } {
	const midnightUtc = Date.parse(`${date}T00:00:00Z`);
	const isRealDate =
		/^\d{4}-\d{2}-\d{2}$/.test(date) &&
		!Number.isNaN(midnightUtc) &&
		new Date(midnightUtc).toISOString().slice(0, 10) === date;
	if (!isRealDate) throw new RangeError(`Not a date: ${date}`);
	const start = midnightUtc + 12 * HOUR - INDIA_OFFSET;
	return { start: new Date(start), end: new Date(start + DAY) };
}

export function addDays(date: string, days: number): string {
	return indiaDate(new Date(nightSpan(date).start.getTime() + days * DAY));
}
