import type { PublishedDestination } from '../core/contracts.ts';
import { problems } from '../destinations/repository.ts';
import { PLAN_RULES } from './rules.ts';
import type { Exclusion, PlanRequest, PlanWorld, Site, Trip } from './types.ts';
import { whyNot } from './words.ts';

// Step 3: published destinations with current checks and a trip within the limit (docs/PLANNING_ENGINE.md,
// section 9, the rules that apply to a destination as a whole). Unpublished places are never named, not even
// under "Why not…?".

export type Candidate = { site: Site; trip: Trip; staying: boolean };

export const checkedSite = (destination: PublishedDestination): Site => ({
	kind: 'checked',
	id: destination.id,
	name: destination.name,
	at: destination.at,
	destination,
	open: null
});

export function findCandidates(request: PlanRequest, world: PlanWorld): { candidates: Candidate[]; excluded: Exclusion[] } {
	const candidates: Candidate[] = [];
	const excluded: Exclusion[] = [];
	const origin = world.region.origins.find(({ id }) => id === request.originId)!;

	const ordered = world.destinations.filter((d) => d.regionId === request.regionId).toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	for (const destination of ordered) {
		if (destination.status !== 'published') continue;
		const leaveOut = (reason: string) => excluded.push({ destinationId: destination.id, name: destination.name, reason });

		const found = problems(destination, request.now);
		if (found.length) {
			leaveOut(hiddenBecause(found));
			continue;
		}
		const trip = world.trips[request.originId]?.[destination.id]?.[request.mode];
		if (!trip) {
			leaveOut(whyNot.noRoute(origin.name));
			continue;
		}
		if (trip.minutes > request.maxMinutes) {
			leaveOut(whyNot.overLimit(trip.minutes, request.maxMinutes));
			continue;
		}
		const stayConfirmed = destination.stay.value === true || destination.nightAccess.value === 'stay-required';
		const stayNeeded = destination.nightAccess.value === 'stay-required' || trip.minutes >= PLAN_RULES.travel.stayFrom;
		if (trip.minutes >= PLAN_RULES.travel.stayFrom && !stayConfirmed) {
			leaveOut(whyNot.stayUnconfirmed);
			continue;
		}
		if (stayNeeded && request.overnight === 'no') {
			leaveOut(whyNot.needsStay);
			continue;
		}
		candidates.push({ site: checkedSite(destination), trip, staying: stayNeeded || (request.overnight === 'yes' && stayConfirmed) });
	}
	return { candidates, excluded };
}

/** Plain words for why the publishing rules hide a place. The rule names stay out of sight. */
function hiddenBecause(found: string[]): string {
	if (found.some((problem) => problem.startsWith('afterDarkWarning:'))) return whyNot.afterDark;
	if (found.some((problem) => problem.startsWith('reports:'))) return whyNot.reportOpen;
	if (found.includes('recheckBy: the check has expired')) return whyNot.checkExpired;
	return whyNot.notCurrent;
}
