import { isApp } from '../app.ts';
import type { DestinationWeatherProvider } from '../core/contracts.ts';
import { createDestinationWeatherProvider } from '../weather/client.ts';
import { createPhoneDestinationWeather } from '../weather/on-phone.ts';

/** Forecasts for destinations: from Cosmos's weather service on the website, and from Open-Meteo directly in the iPhone app. */
export const destinationWeather = (): DestinationWeatherProvider => (isApp ? createPhoneDestinationWeather() : createDestinationWeatherProvider());
