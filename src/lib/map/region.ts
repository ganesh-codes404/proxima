import { regions } from '#content/regions.ts';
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

/** What the place list's map shows: Hyderabad's region, which has places but no starting neighbourhoods yet. The Plan map uses each region's own box. */
export const REGION: BoundingBox = regions.find(({ id }) => id === 'hyderabad')!.mapBox!;

export const inRegion = (point: GeoPoint) => boxContains(REGION, point);
