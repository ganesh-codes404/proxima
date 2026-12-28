import type { Region, Zone } from '#lib/core/contracts.ts';
import { cities } from './cities.ts';
import bengaluru from './regions/bengaluru/region.json' with { type: 'json' };
import hyderabad from './regions/hyderabad/region.json' with { type: 'json' };

// Stargazing regions. A region reaches as far as trips from its city go, and the city's boundary plays no part.
// Starting neighbourhoods, map areas and data versions come from the pipeline: see pipeline/ and
// src/content/regions/<id>/provenance.json. Never edit region.json by hand; run the pipeline again.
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
		// What a car reaches in 3 hours from any starting point, plus 10 km. Worked out by the pipeline.
		mapBox: hyderabad.mapBox,
		zones: DEFAULT_ZONES,
		modes: ['car', 'two-wheeler'],
		origins: hyderabad.origins,
		data: hyderabad.data
	},
	{
		...fromCity('bengaluru'),
		// What a car reaches in 3 hours from any starting point, plus 10 km. Worked out by the pipeline.
		mapBox: bengaluru.mapBox,
		zones: DEFAULT_ZONES,
		modes: ['car', 'two-wheeler'],
		origins: bengaluru.origins,
		data: bengaluru.data
	}
];
