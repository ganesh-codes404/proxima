import type { Calculated, Destination, DestinationRepository, Fact, PublishedDestination } from '../core/contracts.ts';
import { addDays, indiaDate, isDate } from '../core/night.ts';

/** A check counts for about six months. After that the destination is hidden until someone checks again. */
export const CHECK_LASTS_DAYS = 183;

/**
 * Only published destinations with a current check are ever returned.
 * The types already prevent most mistakes. This also checks while the app runs, because someone's
 * safety depends on it.
 */
export function createDestinationRepository(destinations: Destination[]): DestinationRepository {
	return {
		near: (regionId, today) =>
			destinations.filter(
				(destination): destination is PublishedDestination =>
					destination.regionId === regionId && destination.status === 'published' && problems(destination, today).length === 0
			)
	};
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Why a destination may not be shown. Empty means it may. */
export function problems(destination: Destination, today: Date): string[] {
	const date = indiaDate(today);
	const found: string[] = [];

	for (const [name, fact] of factsOf(destination)) {
		if (fact.value === null) continue;
		if (!isDate(fact.checkedOn)) found.push(`${name}: the check has no valid date`);
		else if (fact.checkedOn > date) found.push(`${name}: the check is dated in the future`);
		if (!['visited', 'phoned', 'official-source'].includes(fact.method)) {
			found.push(`${name}: the check needs a visit, a phone call or an official source`);
		}
		if (fact.method === 'official-source' && !fact.sourceUrl?.startsWith('https://')) {
			found.push(`${name}: an official source needs a link`);
		}
	}
	// Read as general facts, so a wrongly typed entry is still caught.
	const { skySeen, hours, closedMonths } = destination as { skySeen: Fact<unknown>; hours: Fact<unknown>; closedMonths: Fact<unknown> };
	if (skySeen.value !== null && skySeen.method !== 'visited') found.push('skySeen: only a visit can confirm what the sky looked like');
	if (hours.value !== null) {
		const { from, until } = hours.value as { from?: unknown; until?: unknown };
		if (!TIME.test(String(from)) || !TIME.test(String(until))) found.push('hours: not times of day, such as 18:00');
	}
	if (closedMonths.value !== null) {
		const months = closedMonths.value;
		const valid = Array.isArray(months) && months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12) && new Set(months).size === months.length;
		if (!valid) found.push('closedMonths: not a list of months from 1 to 12');
	}

	for (const [name, calculated] of calculatedOf(destination)) {
		if (calculated === null) continue;
		const { source, url, asOf, kind } = (calculated as Partial<Calculated<unknown>>).provenance ?? {};
		const day = typeof asOf === 'string' ? asOf.slice(0, 10) : '';
		if (!source?.trim() || !url?.startsWith('https://') || !isDate(day) || !['calculated', 'estimate'].includes(kind ?? '')) {
			found.push(`${name}: the calculation does not say where it came from`);
		} else if (day > date) found.push(`${name}: the calculation is dated in the future`);
	}

	if (destination.afterDarkWarning.value !== null) found.push('afterDarkWarning: a confirmed source advises against being here after dark');

	for (const report of destination.reports) {
		if (!isDate(report.date) || report.date > date) found.push('reports: a report has no valid date');
		else if (report.status === 'open') found.push(`reports: a problem reported on ${report.date} is being looked into`);
	}

	if (destination.status !== 'published') return found;

	// Read as a general fact, so a wrongly typed entry is still caught.
	const access: Fact<string> = destination.nightAccess;
	if (access.value === null) found.push('nightAccess: not confirmed');
	else {
		if (!['open', 'stay-required', 'booking-required'].includes(access.value)) {
			found.push('nightAccess: the place is not open to visitors at night');
		}
		if (!isDate(destination.recheckBy)) found.push('recheckBy: not a valid date');
		else {
			if (destination.recheckBy < date) found.push('recheckBy: the check has expired');
			if (isDate(access.checkedOn) && destination.recheckBy > addDays(access.checkedOn, CHECK_LASTS_DAYS)) {
				found.push('recheckBy: more than six months after the check');
			}
		}
	}
	if (destination.openSky.value === false) found.push('openSky: there is no open view of the sky');
	if (!isDate(destination.secondReview)) found.push('secondReview: nobody else has read the evidence');
	else if (destination.secondReview > date) found.push('secondReview: dated in the future');
	else if (access.value !== null && destination.secondReview < access.checkedOn) found.push('secondReview: older than the check');
	if (!['public-land', 'private-accepts-bookings'].includes(destination.visitorsWelcome)) {
		found.push('visitorsWelcome: visitors are not openly welcome');
	}
	return found;
}

function factsOf(d: Destination): [string, Fact<unknown>][] {
	const { about, hours, closedMonths, nightAccess, openSky, road, parking, toilets, food, water, stay, phoneSignal, safetyNotes, afterDarkWarning, horizonNotes, skySeen } = d;
	return Object.entries({ about, hours, closedMonths, nightAccess, openSky, road, parking, toilets, food, water, stay, phoneSignal, safetyNotes, afterDarkWarning, horizonNotes, skySeen });
}

function calculatedOf({ skyGlow, drive }: Destination): [string, Calculated<unknown> | null][] {
	return Object.entries({ skyGlow, drive });
}
