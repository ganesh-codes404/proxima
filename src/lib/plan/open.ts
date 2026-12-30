import type { GeoPoint, Mode } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import type { Forecast, OpenSite, PlanWorld, Trip } from '../planner/types.ts';
import { areaName, areasWithin, cautionWords, type RegionAreas } from '../regions/areas.ts';
import { spotMinutes, type TravelFile } from '../regions/travel.ts';

// What planOpen reads, from the files the Plan screen has loaded: the darkest areas within the person's longest trip,
// and the spot they chose, with their trips, darkness and forecasts added to the planner's world (Phase 11).

/** The world's key for the person's own spot. No destination or area is ever called this. */
export const SPOT_ID = 'spot';

export type SpotParts = {
	at: GeoPoint;
	/** From the darkness grid, or null until it loads or where the sky glow has no value. */
	darkness: DarknessAt | null;
	forecast: Forecast | null;
};

export type OpenParts = {
	world: PlanWorld;
	originId: string;
	mode: Mode;
	longest: number;
	travel: TravelFile | null;
	areas: RegionAreas | null;
	spot: SpotParts | null;
};

export type OpenInputs = {
	world: PlanWorld;
	/** The areas first, nearest choice first, then the spot. */
	sites: OpenSite[];
	/** The spot's trip, or null when it is beyond the reachable areas: more than 3 hours away, or with no road. */
	spotTrip: Trip | null;
};

/** The person's spot is planned only as far as the reachable areas tell its trip: to the nearest 15 minutes. */
export function openInputs({ world, originId, mode, longest, travel, areas, spot }: OpenParts): OpenInputs {
	const trips = { ...world.trips, [originId]: { ...(world.trips[originId] ?? {}) } };
	const darkness = { ...world.darkness };
	const forecasts = { ...world.forecasts };
	const sites: OpenSite[] = [];

	if (travel && areas) {
		for (const { area, within, route: _, ...trip } of areasWithin(travel, originId, mode, longest)) {
			const found = areas.areas[area];
			if (!found) continue;
			sites.push({ kind: 'area', id: area, name: areaName(found), at: found.at, road: found.road, within, cautions: found.cautions.map(cautionWords) });
			trips[originId]![area] = { [mode]: trip };
			darkness[area] = found.darkness;
		}
	}

	let spotTrip: Trip | null = null;
	if (travel && spot) {
		const minutes = spotMinutes(travel, originId, mode, spot.at);
		if (minutes) {
			spotTrip = { minutes: minutes.most, fewestMinutes: minutes.fewest, km: null, cityKm: null, warnings: [], closures: [] };
			trips[originId]![SPOT_ID] = { [mode]: spotTrip };
			sites.push({ kind: 'spot', id: SPOT_ID, name: 'Your spot', at: spot.at, road: spot.at, within: [], cautions: [] });
		}
		if (spot.darkness) darkness[SPOT_ID] = spot.darkness;
		else delete darkness[SPOT_ID];
		if (spot.forecast) forecasts[SPOT_ID] = spot.forecast;
		else delete forecasts[SPOT_ID];
	}
	return { world: { ...world, trips, darkness, forecasts }, sites, spotTrip };
}
