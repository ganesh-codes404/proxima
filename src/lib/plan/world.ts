import { meteorShowers } from '#content/meteor-showers.ts';
import type { ClearNights } from '../coming-up/clear-nights.ts';
import type { Destination, Region } from '../core/contracts.ts';
import type { RegionDarkness } from '../map/darkness.ts';
import type { PlanWorld } from '../planner/types.ts';
import type { RegionHorizon } from '../regions/horizon.ts';
import { tripsFrom, type TravelFile } from '../regions/travel.ts';
import type { Forecasts } from '../weather/destinations.ts';

// Everything the planner reads, put together from the files the Plan screen has loaded. A part not loaded yet,
// or that failed to load, is left empty, and the planner then calls that factor unknown.

export type WorldParts = {
	region: Region;
	destinations: Destination[];
	originId: string;
	/** The travel file of the starting point's group. */
	travel: TravelFile | null;
	darkness: RegionDarkness | null;
	horizon: RegionHorizon | null;
	forecasts: Forecasts['forecasts'];
	clearNights: ClearNights | null;
};

export function assembleWorld({ region, destinations, originId, travel, darkness, horizon, forecasts, clearNights }: WorldParts): PlanWorld {
	return {
		region,
		destinations,
		trips: travel ? { [originId]: tripsFrom(travel, originId) } : {},
		darkness: darkness?.destinations ?? {},
		horizons: horizon?.destinations ?? {},
		forecasts,
		clearNights,
		showers: meteorShowers
	};
}

/** The planner with only one destination, for that destination's own page: its best night, or why it has none. */
export const worldFor = (world: PlanWorld, destinationId: string): PlanWorld => ({
	...world,
	destinations: world.destinations.filter(({ id }) => id === destinationId)
});
