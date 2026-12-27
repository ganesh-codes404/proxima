import type { HourWeather, Night } from '../core/contracts.ts';
import { nightSpan } from '../core/night.ts';

// Simple published rules, not a score. These cut-offs are starting points.
// Compare them with real skies, then adjust. See docs/verdict.md
export const RULES = {
	cloudGood: 30, // percent or less
	cloudMixed: 60, // percent or less. Above this is poor
	rainMixed: 30, // percent chance or more
	rainPoor: 60,
	hazeMixed: 0.6, // aerosol optical depth or more
	hazePoor: 1.2,
	brightMoon: 0.4, // share lit or more
	hoursNeeded: 2 // clear hours in a row that make going out worthwhile
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type Reason = 'clear' | 'patchy-cloud' | 'cloudy' | 'rain' | 'hazy' | 'late' | 'bright-moon' | 'moonless';
export type Span = { from: Date; until: Date };
export type Outlook =
	| { known: true; verdict: 'worth-it' | 'maybe' | 'skip'; best: Span | null; reasons: Reason[]; hazeKnown: boolean }
	| { known: false; reason: 'no-forecast' | 'nearly-over' };

export type Grade = 'good' | 'mixed' | 'poor';
export type HourGrade = { grade: Grade; causes: Reason[]; hazeKnown: boolean };
type Slot = Span & HourGrade;

/** When the sky is dark enough for the Moon, planets and bright stars. */
export function viewingHours(night: Night): Span | null {
	if (!night.sunset || !night.sunrise) return null;
	return {
		from: new Date(night.sunset.getTime() + 45 * MINUTE),
		until: new Date(night.sunrise.getTime() - 60 * MINUTE)
	};
}

/** Most people are home by 1 am. Clear skies only after this make a night a "maybe". */
export const lateAfter = (date: string) => new Date(nightSpan(date).start.getTime() + 13 * HOUR);

export function judge(night: Night, weather: HourWeather[], now: Date): Outlook {
	const viewing = viewingHours(night);
	if (!viewing) return { known: false, reason: 'no-forecast' };
	const start = new Date(Math.max(viewing.from.getTime(), now.getTime()));
	if (viewing.until.getTime() - start.getTime() < 30 * MINUTE) return { known: false, reason: 'nearly-over' };

	const slots = weather.flatMap((hour) => slotFor(hour, { from: start, until: viewing.until }));
	const hoursLeft = (viewing.until.getTime() - start.getTime()) / HOUR;
	const needed = Math.min(RULES.hoursNeeded, Math.max(1, Math.floor(hoursLeft)));
	// Judging on half a night of data could mislead, so ask for nearly all of it.
	if (slots.length < Math.floor(hoursLeft) - 1 || slots.length < needed) return { known: false, reason: 'no-forecast' };

	// For someone looking at midnight, the next few hours are still "this evening".
	const late = Math.max(lateAfter(night.date).getTime(), start.getTime() + (needed + 1) * HOUR);
	const evening = slots.filter((slot) => slot.from.getTime() < late);
	const good = (slot: Slot) => slot.grade === 'good';
	const passable = (slot: Slot) => slot.grade !== 'poor';
	const clearEvening = longestRun(evening, good, needed);
	const clearLater = longestRun(slots, good, needed);
	const mixedEvening = longestRun(evening, passable, needed);

	const hazeKnown = slots.some((slot) => slot.hazeKnown);
	const result = (verdict: 'worth-it' | 'maybe' | 'skip', run: Slot[] | null, reasons: Reason[]): Outlook => ({
		known: true,
		verdict,
		best: run && { from: run[0]!.from, until: run.at(-1)!.until },
		reasons: reasons.slice(0, 2),
		hazeKnown
	});

	if (clearEvening) return result('worth-it', clearEvening, ['clear', moonReason(night, clearEvening)]);
	if (clearLater) return result('maybe', clearLater, ['late', moonReason(night, clearLater)]);
	if (mixedEvening) return result('maybe', mixedEvening, [...commonCauses(mixedEvening), moonReason(night, mixedEvening)]);
	return result('skip', null, commonCauses(evening, 'poor'));
}

function slotFor(hour: HourWeather, span: Span): Slot[] {
	const begins = Date.parse(hour.time);
	const from = new Date(Math.max(begins, span.from.getTime()));
	const until = new Date(Math.min(begins + HOUR, span.until.getTime()));
	if (until.getTime() - from.getTime() < 15 * MINUTE) return [];
	return [{ from, until, ...gradeHour(hour) }];
}

/** Good, mixed or poor, from cloud, rain chance and haze. The planner grades its hours the same way. */
export function gradeHour({ cloudPct, rainChancePct, haze }: HourWeather): HourGrade {
	const causes: Reason[] = [];
	let grade: Grade = 'good';
	const lower = (to: Grade, cause: Reason) => {
		causes.push(cause);
		if (grade !== 'poor') grade = to;
	};
	if (rainChancePct >= RULES.rainMixed) lower(rainChancePct >= RULES.rainPoor ? 'poor' : 'mixed', 'rain');
	if (cloudPct > RULES.cloudMixed) lower('poor', 'cloudy');
	else if (cloudPct > RULES.cloudGood) lower('mixed', 'patchy-cloud');
	if (haze !== null && haze >= RULES.hazeMixed) lower(haze >= RULES.hazePoor ? 'poor' : 'mixed', 'hazy');
	return { grade, causes, hazeKnown: haze !== null };
}

/** The longest unbroken stretch, or the earliest of equals. */
function longestRun(slots: Slot[], accept: (slot: Slot) => boolean, needed: number): Slot[] | null {
	let best: Slot[] = [];
	let run: Slot[] = [];
	for (const slot of slots) {
		const follows = run.length > 0 && run.at(-1)!.until.getTime() === slot.from.getTime();
		run = accept(slot) ? (follows ? [...run, slot] : [slot]) : [];
		if (run.length > best.length) best = run;
	}
	return best.length >= needed ? best : null;
}

/** What lowered these hours, most frequent first. */
function commonCauses(slots: Slot[], only?: Grade): Reason[] {
	const counts = new Map<Reason, number>();
	for (const slot of slots) {
		if (only && slot.grade !== only) continue;
		for (const cause of slot.causes) counts.set(cause, (counts.get(cause) ?? 0) + 1);
	}
	return [...counts].toSorted((a, b) => b[1] - a[1]).map(([cause]) => cause);
}

function moonReason(night: Night, run: Slot[]): Reason {
	const hoursWithMoon = run.filter((slot) => moonIsUp(night, slot.from)).length;
	return night.moonLit >= RULES.brightMoon && hoursWithMoon * 2 >= run.length ? 'bright-moon' : 'moonless';
}

export function moonIsUp({ moonrise, moonset }: Night, time: Date): boolean {
	if (moonrise && moonset) {
		return moonrise < moonset ? time >= moonrise && time < moonset : time < moonset || time >= moonrise;
	}
	if (moonrise) return time >= moonrise;
	return moonset ? time < moonset : false;
}
