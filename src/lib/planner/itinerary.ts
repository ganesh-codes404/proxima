import type { Mode, Origin } from '../core/contracts.ts';
import { whatToSee } from '../tonight/looking.ts';
import type { Span } from '../verdict/verdict.ts';
import { leaveFor } from './access.ts';
import { PLAN_RULES } from './rules.ts';
import type { Site, Step, Trip } from './types.ts';
import { rounded } from './window.ts';
import { carry, confirmedNotes, notConfirmed, sentences, steps } from './words.ts';

// Step 10: a plan for the trip, from a fixed template filled with calculated times (docs/PLANNING_ENGINE.md,
// section 12). Times are rounded to 5 minutes: leaving earlier, getting home later.

const MINUTE = 60_000;

export type TripPlan = {
	site: Site;
	origin: Origin;
	mode: Mode;
	trip: Trip;
	staying: boolean;
	window: Span;
	/** One more thing to look at, for the goal or event. */
	goalLine: string | null;
};

export function itinerary({ site, origin, mode, trip, staying, window, goalLine }: TripPlan): Step[] {
	const arrive = rounded(new Date(window.from.getTime() - PLAN_RULES.window.settleMinutes * MINUTE), 'down');
	const { leave, allowance } = leaveFor(trip, arrive);
	const leaving = rounded(leave, 'down');
	const things = whatToSee(site.at, window).map(({ name, what }) => `${name}: ${what}`);
	const travel = trip.fewestMinutes === undefined ? sentences.travel(trip.minutes, mode) : sentences.travelBetween(trip.fewestMinutes, trip.minutes, mode);
	const arriving = { checked: () => steps.arrive(site.name, arrive), area: () => steps.arriveArea(site.name, arrive), spot: () => steps.arriveSpot(arrive) };

	const plan: Step[] = [
		{
			kind: 'leave',
			time: leaving,
			text: steps.leave(origin.name, leaving),
			items: [travel, ...(allowance === null ? [sentences.rushUnknown] : allowance ? [sentences.rush(allowance)] : [])]
		},
		{ kind: 'arrive', time: arrive, text: arriving[site.kind](), items: trip.warnings.map(steps.onTheWay) },
		{
			kind: 'look',
			time: rounded(window.from),
			text: steps.look(rounded(window.from), rounded(window.until)),
			items: [...(goalLine ? [goalLine] : []), ...things]
		}
	];
	if (staying) plan.push({ kind: 'stay', time: null, text: steps.stay, items: [] });
	else {
		const back = rounded(window.until);
		const home = rounded(new Date(window.until.getTime() + trip.minutes * MINUTE), 'up');
		plan.push({ kind: 'head-back', time: back, text: steps.headBack(back), items: [] }, { kind: 'home', time: home, text: steps.home(home), items: [] });
	}
	const first = site.destination
		? [...confirmedNotes(site.destination), ...notConfirmed(site.destination)]
		: site.kind === 'area'
			? [steps.areaStop, ...site.open.cautions, steps.askFirst]
			: [steps.spotAllowed];
	plan.push({
		kind: 'before-you-go',
		time: null,
		text: steps.beforeYouGo,
		items: [...first, ...carry, steps.liveTraffic],
		liveTraffic: site.destination ? site.destination.at : site.open.road
	});
	return plan;
}
