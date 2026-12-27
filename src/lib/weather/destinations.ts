import points from '#content/weather-points.json' with { type: 'json' };
import type { DestinationWeatherProvider, HourWeather, WeatherPoints } from '../core/contracts.ts';

// Forecasts for the planner. Cosmos always asks for every published destination in the region, never only those
// within reach, so the list it sends says nothing about where the person starts.

export type Forecasts = {
	/** The planner's `PlanWorld.forecasts`. */
	forecasts: Record<string, { fetchedAt: Date; hours: HourWeather[] }>;
	/** Destinations with no forecast, and why, so a screen can say "the weather service is not answering". */
	missing: Record<string, 'offline' | 'limit-reached' | 'too-far-ahead' | 'unavailable'>;
};

/** Every published destination in the region, in a fixed order. */
export function weatherIdsFor(regionId: string, known: WeatherPoints = points.points as WeatherPoints): string[] {
	return Object.keys(known)
		.filter((id) => known[id]!.region === regionId)
		.toSorted();
}

export async function regionForecasts(regionId: string, provider: DestinationWeatherProvider, known?: WeatherPoints): Promise<Forecasts> {
	const ids = weatherIdsFor(regionId, known);
	const results = ids.length ? await provider.forecasts(ids) : {};
	const found: Forecasts = { forecasts: {}, missing: {} };
	for (const id of ids) {
		const result = results[id];
		if (result?.ok) found.forecasts[id] = { fetchedAt: new Date(result.provenance.asOf), hours: result.data };
		else found.missing[id] = result ? result.reason : 'unavailable';
	}
	return found;
}
