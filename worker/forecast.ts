import type { HourWeather, WeatherPoints } from '../src/lib/core/contracts.ts';

// Everything the weather service decides, kept apart from Cloudflare so it can be tested.

export const SOURCE = { name: 'Open-Meteo', url: 'https://open-meteo.com/' };

const HOUR = 3_600_000;
/** A forecast is fetched again after this long. */
export const FRESH_FOR = 3 * HOUR;
/** If Open-Meteo is down, an older forecast is still shown, with its age, up to this limit. */
export const USABLE_FOR = 12 * HOUR;
/** Open-Meteo's free limit is 10,000 a day. Stop well before it. */
export const DAILY_CALLS = 8_000;
/**
 * Calls counted for each square: one for cloud and rain, one for haze. Open-Meteo does not say how a request for
 * several places counts, so each place counts in full.
 */
export const CALLS_PER_PLACE = 2;
/** Squares in one request to Open-Meteo. It states no limit. This keeps addresses short, by judgement. */
export const MOST_PER_REQUEST = 50;
/** Destinations in one request to the weather service, so one request can use at most 200 calls. */
export const MOST_PLACES = 100;

export type Forecast = { fetchedAt: number; hours: HourWeather[] };
export type Cell = { lat: number; lon: number };
export type Answer =
	| { ok: true; asOf: string; hours: HourWeather[] }
	| { ok: false; reason: 'limit-reached' | 'unavailable' };
export type PlaceAnswer = Answer | { ok: false; reason: 'unknown-place' };
export type { WeatherPoints };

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

/** Destination ids from a request: lower-case letters, digits and dashes, separated by commas. */
export function idsFrom(query: URLSearchParams): string[] | null {
	const text = query.get('ids') ?? '';
	const ids = text.split(',');
	if (!text || ids.length > MOST_PLACES || !ids.every((id) => /^[a-z0-9-]{1,80}$/.test(id))) return null;
	return [...new Set(ids)];
}

export const keyOf = ({ lat, lon }: Cell) => `${lat},${lon}`;
type Deps = { store: Store; fetch: (url: string) => Promise<Response>; now: number };

export async function forecastFor(cell: Cell, deps: Deps): Promise<Answer> {
	return (await forecastsFor([cell], deps)).get(keyOf(cell))!;
}

/**
 * Forecasts for many squares. Saved ones are reused for three hours. The rest are asked for together, up to
 * `MOST_PER_REQUEST` squares in one request, while the day's calls allow. A square that cannot be fetched gets its
 * older forecast, with its true age, for up to 12 hours.
 */
export async function forecastsFor(cells: Cell[], { store, fetch, now }: Deps): Promise<Map<string, Answer>> {
	const answers = new Map<string, Answer>();
	const saved = new Map<string, Forecast | null>();
	const needed: Cell[] = [];
	for (const cell of cells) {
		const key = keyOf(cell);
		if (saved.has(key)) continue;
		const forecast = store.read(key);
		saved.set(key, forecast);
		if (forecast && now - forecast.fetchedAt < FRESH_FOR) answers.set(key, answer(forecast));
		else needed.push(cell);
	}
	const older = (key: string, reason: 'limit-reached' | 'unavailable'): Answer => {
		const forecast = saved.get(key);
		return forecast && now - forecast.fetchedAt < USABLE_FOR ? answer(forecast) : { ok: false, reason };
	};

	const day = new Date(now).toISOString().slice(0, 10);
	const affordable = Math.max(0, Math.floor((DAILY_CALLS - store.callsOn(day)) / CALLS_PER_PLACE));
	for (const cell of needed.slice(affordable)) answers.set(keyOf(cell), older(keyOf(cell), 'limit-reached'));
	const asking = needed.slice(0, affordable);
	for (let start = 0; start < asking.length; start += MOST_PER_REQUEST) {
		const group = asking.slice(start, start + MOST_PER_REQUEST);
		// Counted before asking, so failed requests count too.
		store.addCalls(day, CALLS_PER_PLACE * group.length);
		const found = await fetchGroup(group, fetch);
		group.forEach((cell, i) => {
			const key = keyOf(cell);
			const hours = found[i];
			if (!hours) return answers.set(key, older(key, 'unavailable'));
			const fresh = { fetchedAt: now, hours };
			store.write(key, fresh);
			answers.set(key, answer(fresh));
		});
	}
	return answers;
}

/** The hours for each square in a group, or null for a square Open-Meteo gave nothing usable for. */
async function fetchGroup(group: Cell[], fetch: Deps['fetch']): Promise<(HourWeather[] | null)[]> {
	const [weather, air] = await Promise.all([
		fetch(weatherUrl(group))
			.then(readJson)
			.then((answer) => eachPlace(answer, group.length))
			.catch(() => null),
		// Haze is helpful but optional. Without it, the cloud forecast still stands.
		fetch(airUrl(group))
			.then(readJson)
			.then((answer) => eachPlace(answer, group.length))
			.catch(() => null)
	]);
	return group.map((_, i) => {
		try {
			return weather ? combine(weather[i], air?.[i] ?? null) : null;
		} catch {
			return null;
		}
	});
}

/**
 * One answer for each place asked for, in the order asked. Open-Meteo answers several places with a list, in order,
 * and marks every entry after the first with its position as `location_id`. Coordinates cannot be matched, because
 * Open-Meteo moves each point to its own grid.
 */
export function eachPlace(answer: unknown, count: number): unknown[] {
	if (count === 1 && !Array.isArray(answer)) return [answer];
	if (!Array.isArray(answer) || answer.length !== count) throw new Error('Open-Meteo answered for the wrong number of places');
	const placed: unknown[] = Array.from({ length: count });
	answer.forEach((entry, i) => {
		const at = (entry as { location_id?: unknown } | null)?.location_id ?? 0;
		const position = typeof at === 'number' && Number.isInteger(at) ? at : -1;
		if (position !== i) throw new Error('Open-Meteo answered out of order');
		placed[i] = entry;
	});
	return placed;
}

/** Forecasts for destinations, by id. An id that is not a published destination is never looked up. */
export async function destinationForecasts(
	ids: string[],
	points: WeatherPoints,
	forecasts: (cells: Cell[]) => Promise<Map<string, Answer>>
): Promise<Record<string, PlaceAnswer>> {
	const known = ids.filter((id) => Object.hasOwn(points, id));
	const found = await forecasts(known.map((id) => ({ lat: points[id]!.lat, lon: points[id]!.lon })));
	return Object.fromEntries(
		ids.map((id): [string, PlaceAnswer] => [id, Object.hasOwn(points, id) ? found.get(keyOf(points[id]!))! : { ok: false, reason: 'unknown-place' }])
	);
}

const answer = ({ fetchedAt, hours }: Forecast): Answer => ({
	ok: true,
	asOf: new Date(fetchedAt).toISOString(),
	hours
});

const place = (cells: Cell[]) =>
	`latitude=${cells.map(({ lat }) => lat).join(',')}&longitude=${cells.map(({ lon }) => lon).join(',')}&timeformat=unixtime`;
/**
 * The models whose cloud is averaged. Against the satellite record for 2025, in 51 squares across the six states, the
 * mean of these four foresaw clear nights better than any one of them, at every lead from tonight to 7 days
 * (docs/reports/forecast-confidence.md). Eight values an hour, under the 10 that would count as a second call.
 */
export const CLOUD_MODELS = ['best_match', 'ecmwf_ifs025', 'gfs_seamless', 'jma_seamless'] as const;
const weatherUrl = (cells: Cell[]) =>
	`https://api.open-meteo.com/v1/forecast?${place(cells)}&forecast_days=9&hourly=cloud_cover,precipitation_probability&models=${CLOUD_MODELS.join(',')}`;
const airUrl = (cells: Cell[]) =>
	`https://air-quality-api.open-meteo.com/v1/air-quality?${place(cells)}&forecast_days=7&hourly=aerosol_optical_depth,pm2_5`;

async function readJson(response: Response): Promise<unknown> {
	if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
	return response.json();
}

type Series = Record<string, (number | null)[]>;

export function combine(weather: unknown, air: unknown): HourWeather[] {
	// One model answers with plain names; several with each name followed by the model's (cloud_cover_best_match).
	const several = hourly(weather, ['time', 'cloud_cover_best_match', 'precipitation_probability_best_match']);
	const w = several ?? hourly(weather, ['time', 'cloud_cover', 'precipitation_probability']);
	if (!w) throw new Error('Open-Meteo sent an unexpected answer');
	const clouds = several
		? CLOUD_MODELS.map((model) => w[`cloud_cover_${model}`]).filter((series) => Array.isArray(series) && series.length === w.time!.length)
		: [w.cloud_cover!];
	const rain = several ? w.precipitation_probability_best_match! : w.precipitation_probability!;
	const a = hourly(air, ['time', 'aerosol_optical_depth', 'pm2_5']);
	const airRow = new Map(a?.time?.map((time, i) => [time, i]));

	const hours = w.time!.flatMap((time, i): HourWeather[] => {
		const values = clouds.map((series) => series![i]).filter((v): v is number => typeof v === 'number');
		const rainChancePct = rain[i];
		// An hour with gaps is left out rather than guessed. Best match must have it; other models may end sooner.
		if (typeof time !== 'number' || typeof clouds[0]![i] !== 'number' || typeof rainChancePct !== 'number') return [];
		const row = airRow.get(time);
		const cloudPct = Math.round((10 * values.reduce((sum, v) => sum + v, 0)) / values.length) / 10;
		return [
			{
				time: new Date(time * 1000).toISOString(),
				cloudPct,
				rainChancePct,
				haze: row === undefined ? null : (a!.aerosol_optical_depth![row] ?? null),
				pm25: row === undefined ? null : (a!.pm2_5![row] ?? null),
				...(values.length > 1 ? { cloudModels: values.length, cloudSpreadPct: Math.max(...values) - Math.min(...values) } : {})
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
