import type { GeoPoint } from '#lib/core/contracts.ts';

// Names and coordinates: GeoNames (https://www.geonames.org/), CC BY 4.0.
export type City = { id: string; name: string; state: string; at: GeoPoint };

export const cities: City[] = [
	{ id: 'hyderabad', name: 'Hyderabad', state: 'Telangana', at: { lat: 17.38405, lon: 78.45636 } },
	{ id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', at: { lat: 12.97194, lon: 77.59369 } }
];
