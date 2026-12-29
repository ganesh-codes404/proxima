import type { Destination, WeatherPoints } from '../core/contracts.ts';
import { roundPoint } from '../core/location.ts';
import type { RegionAreas } from '../regions/areas.ts';

/**
 * The weather squares Cosmos may ask about, by id: every published destination, then every dark area (Phase 11),
 * each at the 10 km square around it. The weather service fetches only these, and a region's Plan screen always asks
 * for all of its own, so what it asks says nothing about where the person starts. No draft or lead is ever listed.
 */
export function weatherPointsFor(destinations: Destination[], areas: Record<string, RegionAreas>): WeatherPoints {
	const published = destinations
		.filter(({ status }) => status === 'published')
		.toSorted((a, b) => (a.id < b.id ? -1 : 1))
		.map(({ id, regionId, at }): [string, WeatherPoints[string]] => [id, { region: regionId, ...roundPoint(at) }]);
	const dark = Object.entries(areas)
		.toSorted(([a], [b]) => (a < b ? -1 : 1))
		.flatMap(([regionId, file]) =>
			Object.entries(file.areas)
				.toSorted(([a], [b]) => (a < b ? -1 : 1))
				.map(([id, { at }]): [string, WeatherPoints[string]] => [id, { region: regionId, ...roundPoint(at) }])
		);
	return Object.fromEntries([...published, ...dark]);
}
