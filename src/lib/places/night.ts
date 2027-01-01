import { isApp } from '../app.ts';
import type { HourWeather } from '../core/contracts.ts';
import { roundPoint } from '../core/location.ts';
import { loadSpot, type Spot, type SpotWorld } from '../spot/load.ts';
import { createWeatherProvider } from '../weather/client.ts';
import { createPhoneWeatherProvider } from '../weather/on-phone.ts';

// What a place's night is worked out from: its maps (darkness, horizon, restricted land), fetched as small files, and
// the forecast for its 10 km square. The same for a place's page and for a plan.

export type NightInputs = { world: SpotWorld; weather: { hours: HourWeather[]; asOf: string } | null; note: string };

let provider: ReturnType<typeof createWeatherProvider> | null = null;

export async function loadNightInputs(spot: Spot): Promise<NightInputs> {
	provider ??= isApp ? createPhoneWeatherProvider() : createWeatherProvider();
	const [world, forecast] = await Promise.all([loadSpot(spot), provider.forecast(roundPoint(spot.at))]);
	return {
		world,
		weather: forecast.ok ? { hours: forecast.data, asOf: forecast.provenance.asOf ?? new Date().toISOString() } : null,
		note: forecast.ok ? '' : forecast.reason === 'offline' ? 'You are offline, so there is no forecast.' : 'The forecast is not available right now.'
	};
}
