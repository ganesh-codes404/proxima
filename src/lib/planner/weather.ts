import { clearPct, CLEAR_NIGHTS_SOURCE, type ClearNights } from '../coming-up/clear-nights.ts';
import type { GeoPoint } from '../core/contracts.ts';
import { gradeHour, type Grade, type Reason } from '../verdict/verdict.ts';
import { PLAN_RULES } from './rules.ts';
import type { Factor, Forecast } from './types.ts';
import type { Slot } from './window.ts';
import { sentences } from './words.ts';

// Step 6: each hour graded good, mixed or poor with Tonight's rules (docs/PLANNING_ENGINE.md, section 5).

const { weather: RULES } = PLAN_RULES;

/** An hour's grade, or null where the forecast does not reach. */
export type HourOutlook = { grade: Grade | null; causes: Reason[]; hazeKnown: boolean };

/** Forecast hours start on the hour, as the slots do. */
export function outlookFor(forecast: Forecast | undefined, slot: Slot): HourOutlook {
	const hour = forecast?.hours.find(({ time }) => Date.parse(time) === slot.hourStart.getTime());
	return hour ? gradeHour(hour) : { grade: null, causes: [], hazeKnown: false };
}

/** How much one hour counts towards the weather factor, at the low end and the high end. */
function counts({ grade, hazeKnown }: HourOutlook): [number, number] {
	if (grade === null) return [0, 1];
	if (grade === 'poor') return [0, 0];
	if (grade === 'mixed') return [RULES.mixedCounts, RULES.mixedCounts];
	return [hazeKnown ? 1 : RULES.goodWithoutHaze, 1];
}

/** The share of the night's usable hours that is good, a mixed hour counting half. Missing data never helps. */
export function weatherFactor(outlooks: HourOutlook[], clearNights: ClearNights | null, at: GeoPoint, from: Date, date: string): Factor {
	let low = 0;
	let high = 0;
	for (const outlook of outlooks) {
		const [l, h] = counts(outlook);
		low += l;
		high += h;
	}
	const n = Math.max(1, outlooks.length);
	const known = outlooks.filter(({ grade }) => grade !== null).length;
	if (known === 0) {
		const typical = clearPct(clearNights, at, from);
		return {
			name: 'weather',
			range: [0, 1],
			known: 'unknown',
			source: `${CLEAR_NIGHTS_SOURCE.name}, clear nights in ${CLEAR_NIGHTS_SOURCE.years}`,
			sentence: sentences.weatherTypical(typical, date),
			details: typical === null ? [] : [`${typical}% of nights clear in this one-degree square, this month and time of night.`]
		};
	}
	const graded = outlooks.filter(({ grade }) => grade !== null);
	const hazeless = graded.some(({ hazeKnown }) => !hazeKnown);
	return {
		name: 'weather',
		range: [low / n, high / n],
		known: 'forecast',
		source: 'Open-Meteo forecast',
		sentence: sentences.weather([low / n, high / n]),
		details: [
			`${graded.filter(({ grade }) => grade === 'good').length} good, ${graded.filter(({ grade }) => grade === 'mixed').length} mixed and ${graded.filter(({ grade }) => grade === 'poor').length} poor of ${outlooks.length} hours; ${outlooks.length - known} not yet forecast.`,
			...(hazeless ? ['Aerosol optical depth is not forecast for some hours.'] : [])
		]
	};
}
