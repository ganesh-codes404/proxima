import { addDays, isDate, nightOf } from '../core/night.ts';
import { plannableEvents, type PlannableEvent } from './events.ts';
import { PLAN_RULES } from './rules.ts';
import { weightsFor } from './score.ts';
import type { PlanRequest, PlanWorld } from './types.ts';

// Step 1: receive the request and refuse one that cannot be planned, saying why.

export type Checked = { nights: string[]; event: PlannableEvent | null };

export function checkRequest(request: PlanRequest, world: PlanWorld): { problems: string[] } | Checked {
	const problems: string[] = [];
	const { region } = world;
	const { timeline, now } = request;
	if (request.regionId !== region.id) problems.push(`The plan is for ${request.regionId}, but the data is for ${region.id}.`);
	if (!region.origins.some(({ id }) => id === request.originId)) problems.push('Choose a starting neighbourhood from the list.');
	if (!region.modes.includes(request.mode)) problems.push('Choose a way of travelling from the list.');
	if (!(Number.isFinite(request.maxMinutes) && request.maxMinutes > 0)) problems.push('Choose the longest trip you would make.');
	if (!(now instanceof Date) || Number.isNaN(now.getTime())) problems.push('The current time is missing.');

	const weights = Object.values(request.weights ?? {});
	if (weights.some((w) => !(Number.isFinite(w) && w >= 0))) problems.push('Each weight must be zero or more.');
	else if (!Object.values(weightsFor(request.goal, request.weights)).every(Number.isFinite)) problems.push('At least one weight must be more than zero.');

	const nights: string[] = [];
	if (!isDate(timeline.from) || !isDate(timeline.to)) problems.push('Choose dates for the trip.');
	else if (timeline.to < timeline.from) problems.push('The last date comes before the first.');
	else if (problems.length === 0 && timeline.from < nightOf(now)) problems.push('The first date has already passed.');
	else {
		for (let date = timeline.from; date <= timeline.to && nights.length <= PLAN_RULES.request.longestNights; date = addDays(date, 1)) nights.push(date);
		if (nights.length > PLAN_RULES.request.longestNights) problems.push(`Choose at most ${PLAN_RULES.request.longestNights} nights.`);
	}

	let event: PlannableEvent | null = null;
	const { goal } = request;
	if (typeof goal === 'object' && problems.length === 0) {
		event = plannableEvents(timeline.from, timeline.to, region.reference, world.showers).find(({ id }) => id === goal.eventId) ?? null;
		if (!event) problems.push('That event is not a meteor shower or an eclipse of the Moon within the chosen dates.');
	}
	if (problems.length) return { problems };
	// An eclipse happens on one night. A meteor shower can be worth a night either side of its best.
	return { nights: event?.event.kind === 'lunar-eclipse' ? [event.night] : nights, event };
}
