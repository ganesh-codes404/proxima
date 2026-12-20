import type { HourWeather, Result, WeatherProvider } from '../core/contracts.ts';

type Answer = { ok: true; asOf: string; hours: HourWeather[] } | { ok: false; reason: 'limit-reached' | 'unavailable' };

const offline = () => globalThis.navigator?.onLine === false;

/** Checks an answer from the weather service and says where it came from. */
export function answerOf(answer: Answer): Result<HourWeather[]> {
	if (!answer.ok) return { ok: false, reason: answer.reason === 'unavailable' && offline() ? 'offline' : answer.reason };
	if (!answer.hours.length || Number.isNaN(Date.parse(answer.asOf))) return { ok: false, reason: 'unavailable' };
	return {
		ok: true,
		data: answer.hours,
		provenance: { kind: 'forecast', source: 'Open-Meteo', url: 'https://open-meteo.com/', asOf: answer.asOf }
	};
}

/** Asks Cosmos's own weather service. A failure always comes back as a reason, never as an error. */
export function createWeatherProvider(request: typeof fetch = fetch): WeatherProvider {
	return {
		async forecast({ lat, lon }) {
			let response: Response;
			try {
				response = await request(`/api/weather?lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(15_000) });
			} catch {
				return { ok: false, reason: offline() ? 'offline' : 'unavailable' };
			}
			try {
				return answerOf((await response.json()) as Answer);
			} catch {
				return { ok: false, reason: 'unavailable' };
			}
		}
	};
}
