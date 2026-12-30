import type { BoundingBox, GeoPoint, Mode } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { areaTripsFrom, type AreaTrip, type TravelFile } from './travel.ts';

/**
 * What the pipeline writes to src/content/regions/<id>/areas.json: the darkest areas trips reach (Phase 11). An area
 * is never a place to stop, because nobody has checked anything in it. See pipeline/cosmos_pipeline/areas.py
 */
export type RegionAreas = {
	/** The longest trips each starting point has a darkest area for, in minutes. */
	limits: number[];
	areas: Record<string, DarkArea>;
	layers: Record<string, string>;
};

export type DarkArea = {
	/** The nearest town or village to the middle of the area, and how far it is. */
	near: { name: string; km: number };
	/** The middle of the area: where the sky, the weather and the darkness are judged. */
	at: GeoPoint;
	/** The road nearest the middle that trips end on. */
	road: GeoPoint;
	box: BoundingBox;
	/** The median of the 2025 sky glow in the area, with its growth since 2014 at its middle. */
	darkness: DarknessAt;
	/** Land the map marks as restricted near the middle or the road, and how far its edge is. */
	cautions: { name: string | null; kind: string; km: number }[];
};

/** An area is named by its town or village only when the place is this close to its middle. Kilometres. */
export const NAMED_WITHIN = 6;

/** "the area around Devupalle", or "an area 8 km from Devupalle". */
export const areaName = ({ near }: Pick<DarkArea, 'near'>) =>
	near.km <= NAMED_WITHIN ? `Around ${near.name}` : `${Math.round(near.km)} km from ${near.name}`;

/** Restricted land near an area, in plain words for the plan's limitations. */
export function cautionWords({ name, kind, km }: DarkArea['cautions'][number]): string {
	const what = /^[aeiou]/.test(kind) ? `an ${kind}` : kind.endsWith(' land') ? kind : `a ${kind}`;
	const distance = km < 1.5 ? 'about 1 km' : `about ${Math.round(km)} km`;
	if (kind === 'military land') return `The map marks military land ${distance} away${name ? `, ${name}` : ''}: never go onto it`;
	return `The map marks ${name ?? 'land'}, ${what}, ${distance} away: do not go into it at night unless you have booked an official stay`;
}

/** The darkest areas from a starting point for trips up to `longest` minutes: one for each limit within it, nearest first. */
export function areasWithin(file: TravelFile, originId: string, mode: Mode, longest: number): AreaTrip[] {
	return areaTripsFrom(file, originId, mode)
		.filter(({ within }) => Math.min(...within) <= longest)
		.toSorted((a, b) => Math.min(...a.within) - Math.min(...b.within));
}

