import { dev } from '$app/env';
import type { Place } from '../core/contracts.ts';
import { createPlaceRepository } from './repository.ts';

/** What may be on screen today: published places whose checks are current, and drafts while developing. */
export function shownPlaces(places: Place[], cityId: string, today: Date): Place[] {
	const drafts = dev ? places.filter((place) => place.status === 'draft' && place.cityId === cityId) : [];
	return [...createPlaceRepository(places).near(cityId, today), ...drafts];
}
