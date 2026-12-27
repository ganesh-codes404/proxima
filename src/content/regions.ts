import type { Region, Zone } from '#lib/core/contracts.ts';
import { cities } from './cities.ts';

// Stargazing regions. A region reaches as far as trips from its city go, and the city's boundary plays no part.
// Starting neighbourhoods, map areas and data versions come from the pipeline (docs/ROADMAP.md, Phase 2).
// Rules every region must pass are in src/lib/regions/regions.ts.

/** The default bands of travel time. People will be able to choose their own. */
export const DEFAULT_ZONES: Zone[] = [
	{ id: 'quick', fromMinutes: 0, toMinutes: 45 },
	{ id: 'outing', fromMinutes: 45, toMinutes: 90 },
	{ id: 'dark', fromMinutes: 90, toMinutes: 180 },
	{ id: 'destination', fromMinutes: 180, toMinutes: null }
];

/** The region's name and point are the city's own, so there is one source for them. */
function fromCity(id: string) {
	const city = cities.find((city) => city.id === id);
	if (!city) throw new Error(`There is no city called ${id}`);
	return { id: city.id, name: city.name, state: city.state, reference: city.at, timezone: 'Asia/Kolkata' } as const;
}

export const regions: Region[] = [
	{
		...fromCity('hyderabad'),
		// The area the Places map has shown since December 2026. See docs/decisions.md
		mapBox: { west: 75.5, south: 15, east: 81.5, north: 20.5 },
		zones: DEFAULT_ZONES,
		modes: ['car', 'two-wheeler'],
		origins: [],
		data: []
	},
	{
		...fromCity('bengaluru'),
		mapBox: null, // worked out from travel times in Phase 2, then checked to lie wholly inside India
		zones: DEFAULT_ZONES,
		modes: ['car', 'two-wheeler'],
		origins: [],
		data: []
	}
];
