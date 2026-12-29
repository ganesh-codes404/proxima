import { isApp } from '../app.ts';
import type { DestinationWeatherProvider, GeoPoint, WeatherProvider } from '../core/contracts.ts';
import { roundPoint } from '../core/location.ts';
import type { Forecast } from '../planner/types.ts';
import { createDestinationWeatherProvider, createWeatherProvider } from '../weather/client.ts';
import { createPhoneDestinationWeather, createPhoneWeatherProvider } from '../weather/on-phone.ts';

/** Forecasts for destinations: from Cosmos's weather service on the website, and from Open-Meteo directly in the iPhone app. */
export const destinationWeather = (): DestinationWeatherProvider => (isApp ? createPhoneDestinationWeather() : createDestinationWeatherProvider());

/**
 * The forecast for a spot the person chose: its 10 km square, the same as Tonight asks about for their location, from
 * the weather service on the website and from Open-Meteo directly in the iPhone app. Null when there is none.
 */
export async function spotForecast(at: GeoPoint, provider: WeatherProvider = isApp ? createPhoneWeatherProvider() : createWeatherProvider()): Promise<Forecast | null> {
	const result = await provider.forecast(roundPoint(at));
	return result.ok ? { fetchedAt: new Date(result.provenance.asOf), hours: result.data } : null;
}
