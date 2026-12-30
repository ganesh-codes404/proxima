import type { GeoPoint, Mode } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { darknessMoment } from '../planner/darkness.ts';
import type { Air } from '../planner/haze.ts';
import { areaName, areasWithin, cautionWords, type RegionAreas } from '../regions/areas.ts';
import type { TravelFile } from '../regions/travel.ts';
import { position } from '../sky/engine.ts';

// Home's "How many stars could you see tonight?": the share of a truly dark sky's stars at one moment, Moon included,
// for where the person starts and for the darkest areas their trips reach. It is the planner's own darkness model
// (docs/PLANNING_ENGINE.md, section 4), haze included: the same numbers the Discover screen's star meters draw.

export type Stars = {
	/** The low and high ends of the share, 0 to 1. */
	range: [number, number];
	/** False where the sky glow has no value, so no stars are drawn rather than a guess. */
	known: boolean;
	/** The haze the stars were dimmed by, and where it came from, or null without it. */
	air: Air | null;
};

/** The share of stars overhead at `at`, at `moment`, with the Moon where it will be then and the night's air. */
export function starsAt(darkness: DarknessAt | null, at: GeoPoint, moment: Date, air: Air | null = null): Stars {
	if (!darkness) return { range: [0, 0], known: false, air };
	const { withMoon } = darknessMoment(darkness, position('Moon', at, moment), air);
	return { range: [withMoon.low, withMoon.high], known: true, air };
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

/**
 * The darkest areas trips from `originId` reach within `longest` minutes, nearest first, with their stars at
 * `moment`. `airOf` gives each area's air: its own forecast haze, or typical for the month.
 */
export function darkestReached(
	travel: TravelFile,
	areas: RegionAreas,
	originId: string,
	mode: Mode,
	longest: number,
	moment: Date,
	airOf: (id: string, at: GeoPoint) => Air | null = () => null
): ReachedArea[] {
	return areasWithin(travel, originId, mode, longest).flatMap(({ area, within, minutes }) => {
		const found = areas.areas[area];
		if (!found) return [];
		return [{ id: area, name: areaName(found), at: found.at, minutes, within, cautions: found.cautions.map(cautionWords), stars: starsAt(found.darkness, found.at, moment, airOf(area, found.at)) }];
	});
}
