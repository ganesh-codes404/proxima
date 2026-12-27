import points from '#content/weather-points.json' with { type: 'json' };
import { destinationForecasts, forecastFor, forecastsFor, type Forecast, type Store } from '../../../worker/forecast.ts';
import type { DestinationWeatherProvider, HourWeather, Result, WeatherPoints, WeatherProvider } from '../core/contracts.ts';
import { answerOf, placeAnswerOf } from './client.ts';

// The phone app has no Cosmos server to ask, so it does the weather service's job itself:
// the same rounded square, the same rules, and recent forecasts kept on the phone.

const KEY = 'forecast ';
function onThisPhone(storage: Storage): Store {
	const recall = (key: string) => {
		try {
			return JSON.parse(storage.getItem(key) ?? 'null');
		} catch {
			return null;
		}
	};
	const keep = (key: string, value: unknown) => {
		try {
			storage.setItem(key, JSON.stringify(value));
		} catch {
			// A full phone only means asking again next time.
		}
	};
	return {
		read: (cell) => recall(KEY + cell) as Forecast | null,
		write(cell, forecast) {
			const old = Object.keys(storage).filter((key) => key.startsWith(KEY) && key !== KEY + cell);
			for (const key of old) if ((recall(key)?.fetchedAt ?? 0) < forecast.fetchedAt - 86_400_000) storage.removeItem(key);
			keep(KEY + cell, forecast);
		},
		callsOn(day) {
			const calls = recall('weather calls');
			return calls?.day === day ? calls.total : 0;
		},
		addCalls(day, total) {
			keep('weather calls', { day, total: this.callsOn(day) + total });
		}
	};
}

type Ask = (url: string) => Promise<Response>;
const askOpenMeteo: Ask = (url) => fetch(url, { signal: AbortSignal.timeout(12_000) });

export function createPhoneWeatherProvider(storage: Storage = localStorage, ask: Ask = askOpenMeteo): WeatherProvider {
	const store = onThisPhone(storage);
	return {
		forecast: async (cell) => answerOf(await forecastFor(cell, { store, fetch: ask, now: Date.now() }))
	};
}

/**
 * Forecasts for destinations, asked of Open-Meteo for each one's own 10 km square, with the same rules, limits and
 * saved forecasts as the weather service. Only published destinations have a square to ask about.
 */
export function createPhoneDestinationWeather(
	storage: Storage = localStorage,
	ask: Ask = askOpenMeteo,
	known: WeatherPoints = points.points as WeatherPoints,
	now: () => number = Date.now
): DestinationWeatherProvider {
	const store = onThisPhone(storage);
	return {
		async forecasts(ids) {
			const answers = await destinationForecasts(ids, known, (cells) => forecastsFor(cells, { store, fetch: ask, now: now() }));
			return Object.fromEntries(ids.map((id): [string, Result<HourWeather[]>] => [id, placeAnswerOf(answers[id]!)]));
		}
	};
}
