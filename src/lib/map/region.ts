import type { GeoPoint } from '../core/contracts.ts';

/**
 * The only part of the world the map can show. It lies wholly inside India, so no national border is ever
 * on screen and none has to be drawn. Widen it only with a border India accepts. See docs/decisions.md
 */
export const REGION = { west: 75.5, south: 15, east: 81.5, north: 20.5 };

export const inRegion = ({ lat, lon }: GeoPoint) =>
	lat > REGION.south && lat < REGION.north && lon > REGION.west && lon < REGION.east;
