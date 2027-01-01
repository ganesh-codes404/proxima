import type { BoundingBox, GeoPoint } from '../core/contracts.ts';

/**
 * Areas in which every piece of land is Indian, so a map that stays inside one never shows a national border
 * and none has to be drawn. Every region's map must fit inside one of them. Add or widen one only with a
 * border India accepts. See docs/decisions.md and tests/map.test.ts
 *
 * Southern India: Sri Lanka's northern tip lies near 9.8° N, and India's land borders all lie north of 21° N
 * or east of 87° E.
 */
export const INDIA_ONLY: BoundingBox[] = [{ west: 72, south: 10, east: 87, north: 21 }];

export const boxContains = ({ west, south, east, north }: BoundingBox, { lat, lon }: GeoPoint) =>
	lat > south && lat < north && lon > west && lon < east;

export const boxInside = (inner: BoundingBox, outer: BoundingBox) =>
	inner.west >= outer.west && inner.east <= outer.east && inner.south >= outer.south && inner.north <= outer.north;

/**
 * What the place list's map shows, and the area of its pre-made glow picture (scripts/build-sky-glow.mjs): the box
 * Hyderabad's places were first shown in, in December 2026. Fixed, because the picture is drawn for exactly this box.
 * The Plan map uses each region's own box, from the pipeline.
 */
export const REGION: BoundingBox = { west: 75.5, south: 15, east: 81.5, north: 20.5 };

export const inRegion = (point: GeoPoint) => boxContains(REGION, point);

/**
 * What Explore's map can show: all six states Cosmos maps, from Kanyakumari to northern Maharashtra. No rectangle
 * that holds Tamil Nadu's coast can leave out northern Sri Lanka, so that one corner is covered by EXPLORE_MASK, drawn
 * above everything in the colour of the sea: no border, no name and no glow of another country ever shows. Every
 * other neighbour lies outside the box. See docs/decisions.md and tests/map.test.ts
 */
export const EXPLORE_VIEW: BoundingBox = { west: 72.5, south: 7.9, east: 85, north: 22.4 };
/** Sri Lanka's land, with sea all round it and no Indian land inside: Rameswaram and Dhanushkodi lie west of 79.5° E. */
export const EXPLORE_MASK: BoundingBox = { west: 79.55, south: 5.7, east: 82.2, north: 9.9 };
/** The six-state sky glow picture under Explore's map (scripts/build-sky-glow.mjs --wide). */
export const STATES_GLOW: BoundingBox = { west: 72, south: 7.6, east: 85.5, north: 23.4 };
