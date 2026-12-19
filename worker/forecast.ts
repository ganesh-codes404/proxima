import type { HourWeather } from '../src/lib/core/contracts.ts';

// Everything the weather service decides, kept apart from Cloudflare so it can be tested.

export const SOURCE = { name: 'Open-Meteo', url: 'https://open-meteo.com/' };

const HOUR = 3_600_000;
/** A forecast is fetched again after this long. */
export const FRESH_FOR = 3 * HOUR;
/** If Open-Meteo is down, an older forecast is still shown, with its age, up to this limit. */
export const USABLE_FOR = 12 * HOUR;
/** Open-Meteo's free limit is 10,000 a day. Stop well before it. */
export const DAILY_CALLS = 8_000;
const CALLS_PER_FETCH = 2;

export type Forecast = { fetchedAt: number; hours: HourWeather[] };
export type Cell = { lat: number; lon: number };
export type Answer =
	| { ok: true; asOf: string; hours: HourWeather[] }
	| { ok: false; reason: 'limit-reached' | 'unavailable' };

export interface Store {
	read(cell: string): Forecast | null;
	write(cell: string, forecast: Forecast): void;
	/** Calls made on a UTC day, which is how Open-Meteo counts. */
	callsOn(day: string): number;
	addCalls(day: string, calls: number): void;
}

/** Accepts only points already rounded to 0.1 degree, in and around India. */
export function cellFrom(query: URLSearchParams): Cell | null {
	const read = (name: string, low: number, high: number) => {
		const text = query.get(name) ?? '';
		const value = Number(text);
		return /^\d{1,2}(\.\d)?$/.test(text) && value >= low && value <= high ? value : null;
	};
	const lat = read('lat', 6, 38);
	const lon = read('lon', 68, 98);
	return lat === null || lon === null ? null : { lat, lon };
}

export async function forecastFor(
	cell: Cell,
	{ store, fetch, now }: { store: Store; fetch: (url: string) => Promise<Response>; now: number }
): Promise<Answer> {
	const key = `${cell.lat},${cell.lon}`;
	const saved = store.read(key);
	if (saved && now - saved.fetchedAt < FRESH_FOR) return answer(saved);

	const older = (reason: 'limit-reached' | 'unavailable'): Answer =>
		saved && now - saved.fetchedAt < USABLE_FOR ? answer(saved) : { ok: false, reason };

	const day = new Date(now).toISOString().slice(0, 10);
	if (store.callsOn(day) + CALLS_PER_FETCH > DAILY_CALLS) return older('limit-reached');
	// Counted before asking, so failed requests count too.
	store.addCalls(day, CALLS_PER_FETCH);

	try {
		const [weather, air] = await Promise.all([
			fetch(weatherUrl(cell)).then(readJson),
			// Haze is helpful but optional. Without it, the cloud forecast still stands.
			fetch(airUrl(cell)).then(readJson).catch(() => null)
		]);
		const fresh = { fetchedAt: now, hours: combine(weather, air) };
		store.write(key, fresh);
		return answer(fresh);
	} catch {
		return older('unavailable');
	}
}

const answer = ({ fetchedAt, hours }: Forecast): Answer => ({
	ok: true,
	asOf: new Date(fetchedAt).toISOString(),
	hours
});

const place = ({ lat, lon }: Cell) => `latitude=${lat}&longitude=${lon}&timeformat=unixtime`;
const weatherUrl = (cell: Cell) =>
	`https://api.open-meteo.com/v1/forecast?${place(cell)}&forecast_days=9&hourly=cloud_cover,precipitation_probability`;
const airUrl = (cell: Cell) =>
	`https://air-quality-api.open-meteo.com/v1/air-quality?${place(cell)}&forecast_days=7&hourly=aerosol_optical_depth,pm2_5`;

async function readJson(response: Response): Promise<unknown> {
	if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
	return response.json();
}

type Series = Record<string, (number | null)[]>;

export function combine(weather: unknown, air: unknown): HourWeather[] {
	const w = hourly(weather, ['time', 'cloud_cover', 'precipitation_probability']);
	if (!w) throw new Error('Open-Meteo sent an unexpected answer');
	const a = hourly(air, ['time', 'aerosol_optical_depth', 'pm2_5']);
	const airRow = new Map(a?.time?.map((time, i) => [time, i]));

	const hours = w.time!.flatMap((time, i): HourWeather[] => {
		const cloudPct = w.cloud_cover![i];
		const rainChancePct = w.precipitation_probability![i];
		// An hour with gaps is left out rather than guessed.
		if (typeof time !== 'number' || typeof cloudPct !== 'number' || typeof rainChancePct !== 'number') return [];
		const row = airRow.get(time);
		return [
			{
				time: new Date(time * 1000).toISOString(),
				cloudPct,
				rainChancePct,
				haze: row === undefined ? null : (a!.aerosol_optical_depth![row] ?? null),
				pm25: row === undefined ? null : (a!.pm2_5![row] ?? null)
			}
		];
	});
	if (!hours.length) throw new Error('Open-Meteo sent no usable hours');
	return hours;
}

function hourly(answer: unknown, names: string[]): Series | null {
	const series = (answer as { hourly?: Series } | null)?.hourly;
	const complete = series && names.every((name) => Array.isArray(series[name]) && series[name].length === series.time?.length);
	return complete ? series : null;
}
