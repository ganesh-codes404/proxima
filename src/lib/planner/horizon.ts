import { horizonToward, type HorizonAt } from '../regions/horizon.ts';
import type { Direction } from '../sky/stars.ts';
import { PLAN_RULES } from './rules.ts';

// What the land around a place leaves open (docs/PLANNING_ENGINE.md, section 7). Trees, walls and lamps are not
// in the elevation data: visitors' notes about them are shown as words.

const RAD = Math.PI / 180;
const { horizon: RULES } = PLAN_RULES;

/**
 * The share of the sky above `openSkyAbove` degrees that the land leaves open, weighted by how much sky each
 * height holds: a band near the horizon holds more sky than one near the top.
 */
export function openSkyShare(profile: HorizonAt): number {
	const floor = Math.sin(RULES.openSkyAbove * RAD);
	let open = 0;
	for (let direction = 0; direction < 360; direction++) {
		const land = Math.max(RULES.openSkyAbove, horizonToward(profile, direction));
		open += 1 - Math.sin(Math.min(90, land) * RAD);
	}
	return Math.min(1, open / (360 * (1 - floor)));
}

/** Whether something in this direction stands clear of the land. With no profile, the ground is taken as flat. */
export function clearOfLand(profile: HorizonAt | null, { altitude, azimuth }: Direction): boolean {
	const land = profile ? Math.max(0, horizonToward(profile, azimuth)) : 0;
	return altitude >= land + RULES.targetClearance;
}
