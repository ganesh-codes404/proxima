import type { Outlook } from '../../../worker/outlook.ts';
import type { DestinationWeatherProvider, HourWeather, Result, WeatherProvider } from '../core/contracts.ts';

type Answer = { ok: true; asOf: string; hours: HourWeather[] } | { ok: false; reason: 'limit-reached' | 'unavailable' };
type PlaceAnswer = Answer | { ok: false; reason: 'unknown-place' };
/** The weather service answers at most this many destinations at once, its MOST_PLACES. A test keeps the two equal. */
const MOST_PLACES = 100;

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

/** A destination the weather service does not know has no forecast, for the same reason as an outage. */
export const placeAnswerOf = (answer: PlaceAnswer): Result<HourWeather[]> =>
	answer.ok || answer.reason !== 'unknown-place' ? answerOf(answer) : { ok: false, reason: 'unavailable' };

/**
 * Asks Cosmos's own weather service for destinations, by id only, in groups it accepts.
 * A failure always comes back as a reason for each destination, never as an error.
 */
export function createDestinationWeatherProvider(request: typeof fetch = fetch): DestinationWeatherProvider {
	return {
		async forecasts(ids) {
			const results: Record<string, Result<HourWeather[]>> = {};
			for (let start = 0; start < ids.length; start += MOST_PLACES) {
				const group = ids.slice(start, start + MOST_PLACES);
				let answers: Record<string, PlaceAnswer> | null = null;
				let reason: 'offline' | 'unavailable' = 'unavailable';
				try {
					const response = await request(`/api/destination-weather?ids=${group.join(',')}`, { signal: AbortSignal.timeout(20_000) });
					const body = (await response.json()) as { ok: boolean; forecasts?: Record<string, PlaceAnswer> };
					if (body.ok && body.forecasts && typeof body.forecasts === 'object') answers = body.forecasts;
				} catch {
					if (offline()) reason = 'offline';
				}
				for (const id of group) {
					const answer = answers && Object.hasOwn(answers, id) ? answers[id]! : null;
					results[id] = answer ? placeAnswerOf(answer) : { ok: false, reason };
				}
			}
			return results;
		}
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

/** The odds of a clear night for up to three months ahead (worker/outlook.ts). */
export type { NightOdds, Outlook, WindowOdds } from '../../../worker/outlook.ts';
export type OutlookAnswer = Outlook | { ok: false; reason: 'offline' | 'unavailable' | 'limit-reached' };
export type OutlookProvider = { outlook(at: { lat: number; lon: number }): Promise<OutlookAnswer> };

/**
 * Asks Cosmos's own weather service for the outlook of a rounded square. A failure always comes back as a reason,
 * never as an error, and nothing about who asked is sent.
 */
export function createOutlookProvider(request: typeof fetch = fetch): OutlookProvider {
	return {
		async outlook({ lat, lon }) {
			try {
				const response = await request(`/api/outlook?lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(20_000) });
				const body = (await response.json()) as Outlook;
				if (body.ok && Array.isArray(body.nights)) return body;
				return { ok: false, reason: body.ok ? 'unavailable' : body.reason };
			} catch {
				return { ok: false, reason: offline() ? 'offline' : 'unavailable' };
			}
		}
	};
}
