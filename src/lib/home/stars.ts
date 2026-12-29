import type { GeoPoint, Mode } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { darknessMoment } from '../planner/darkness.ts';
import { areaName, areasWithin, cautionWords, type RegionAreas } from '../regions/areas.ts';
import type { TravelFile } from '../regions/travel.ts';
import { position } from '../sky/engine.ts';

// Home's "How many stars could you see tonight?": the share of a truly dark sky's stars at one moment, Moon included,
// for where the person starts and for the darkest areas their trips reach. It is the planner's own darkness model
// (docs/PLANNING_ENGINE.md, section 4), with nothing added: the same numbers the Discover screen's star meters draw.

export type Stars = {
	/** The low and high ends of the share, 0 to 1. */
	range: [number, number];
	/** False where the atlas has no value, so no stars are drawn rather than a guess. */
	known: boolean;
};

/** The share of stars overhead at `at`, at `moment`, with the Moon where it will be then. */
export function starsAt(darkness: DarknessAt | null, at: GeoPoint, moment: Date): Stars {
	if (!darkness) return { range: [0, 0], known: false };
	const { withMoon } = darknessMoment(darkness, position('Moon', at, moment));
	return { range: [withMoon.low, withMoon.high], known: true };
}

export type ReachedArea = {
	id: string;
	name: string;
	at: GeoPoint;
	/** Clear-road minutes, as the travel file gives them. */
	minutes: number;
	/** The trip limits, in minutes, this area is the darkest within. */
	within: number[];
	/** Restricted land the map marks nearby, in words. Always shown with the area. */
	cautions: string[];
	stars: Stars;
};

/** The darkest areas trips from `originId` reach within `longest` minutes, nearest first, with their stars at `moment`. */
export function darkestReached(travel: TravelFile, areas: RegionAreas, originId: string, mode: Mode, longest: number, moment: Date): ReachedArea[] {
	return areasWithin(travel, originId, mode, longest).flatMap(({ area, within, minutes }) => {
		const found = areas.areas[area];
		if (!found) return [];
		return [{ id: area, name: areaName(found), at: found.at, minutes, within, cautions: found.cautions.map(cautionWords), stars: starsAt(found.darkness, found.at, moment) }];
	});
}
