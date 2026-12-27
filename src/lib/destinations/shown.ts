import { dev } from '$app/env';
import type { Destination } from '../core/contracts.ts';
import { createDestinationRepository } from './repository.ts';

/**
 * What may be on screen today: published destinations whose checks are current, and drafts while developing.
 * Candidates never appear, even while developing. They belong in review sheets.
 */
export function shownDestinations(destinations: Destination[], regionId: string, today: Date): Destination[] {
	const drafts = dev ? destinations.filter((d) => d.status === 'draft' && d.regionId === regionId) : [];
	return [...createDestinationRepository(destinations).near(regionId, today), ...drafts];
}
