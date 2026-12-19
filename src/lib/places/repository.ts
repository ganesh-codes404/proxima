import type { Fact, Place, PlaceRepository, PublishedPlace } from '../core/contracts.ts';
import { addDays, indiaDate } from '../core/night.ts';

/** A check counts for about six months. After that the place is hidden until someone checks again. */
export const CHECK_LASTS_DAYS = 183;

/**
 * Only published places with a current check are ever returned.
 * The types already prevent most mistakes. This also checks while the app runs, because someone's
 * safety depends on it.
 */
export function createPlaceRepository(places: Place[]): PlaceRepository {
	return {
		near: (cityId, today) =>
			places.filter(
				(place): place is PublishedPlace =>
					place.cityId === cityId && place.status === 'published' && problems(place, today).length === 0
			)
	};
}

/** Why a place may not be shown. Empty means it may. */
export function problems(place: Place, today: Date): string[] {
	const date = indiaDate(today);
	const found: string[] = [];

	for (const [name, fact] of factsOf(place)) {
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

	if (place.status !== 'published') return found;

	// Read as a general fact, so a wrongly typed entry is still caught.
	const access: Fact<string> = place.nightAccess;
	if (access.value === null) found.push('nightAccess: not confirmed');
	else {
		if (!['open', 'stay-required', 'booking-required'].includes(access.value)) {
			found.push('nightAccess: the place is not open to visitors at night');
		}
		if (!isDate(place.recheckBy)) found.push('recheckBy: not a valid date');
		else {
			if (place.recheckBy < date) found.push('recheckBy: the check has expired');
			if (isDate(access.checkedOn) && place.recheckBy > addDays(access.checkedOn, CHECK_LASTS_DAYS)) {
				found.push('recheckBy: more than six months after the check');
			}
		}
	}
	if (place.openSky.value === false) found.push('openSky: there is no open view of the sky');
	if (!isDate(place.secondReview)) found.push('secondReview: nobody else has read the evidence');
	else if (place.secondReview > date) found.push('secondReview: dated in the future');
	else if (access.value !== null && place.secondReview < access.checkedOn) found.push('secondReview: older than the check');
	if (!['public-land', 'private-accepts-bookings'].includes(place.visitorsWelcome)) {
		found.push('visitorsWelcome: visitors are not openly welcome');
	}
	return found;
}

function factsOf(place: Place): [string, Fact<unknown>][] {
	const { about, nightAccess, openSky, road, toilets, food, stay, phoneSignal, safetyNotes } = place;
	return Object.entries({ about, nightAccess, openSky, road, toilets, food, stay, phoneSignal, safetyNotes });
}

function isDate(text: string): boolean {
	const time = Date.parse(`${text}T00:00:00Z`);
	return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}
