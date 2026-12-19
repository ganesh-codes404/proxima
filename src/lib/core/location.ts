import type { GeoPoint, RoundedPoint } from './contracts.ts';

/**
 * Snaps a location to the nearest 0.1 degree, about 10 km.
 * Weather requests only accept a RoundedPoint, so a precise location cannot leave the device.
 */
export function roundPoint({ lat, lon }: GeoPoint): RoundedPoint {
	if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) {
		throw new RangeError('Location is outside the valid range');
	}
	return { lat: snap(lat), lon: snap(lon) } as RoundedPoint;
}

// Adding 0 turns -0 into 0, so equal places always produce equal values.
const snap = (degrees: number) => Math.round(degrees * 10) / 10 + 0;
