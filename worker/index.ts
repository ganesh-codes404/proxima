import { DurableObject } from 'cloudflare:workers';
import weatherPoints from '../src/content/weather-points.json' with { type: 'json' };
import {
	cellFrom,
	destinationForecasts,
	forecastsFor,
	idsFrom,
	keyOf,
	type Answer,
	type Cell,
	type Forecast,
	type PlaceAnswer,
	type Store,
	type WeatherPoints
} from './forecast.ts';
import { outlooksFor, type Outlook, type OutlookStore, type SavedRuns } from './outlook.ts';

type Env = { WEATHER: DurableObjectNamespace<WeatherStore> };
const store = (env: Env) => env.WEATHER.get(env.WEATHER.idFromName('india'));

// Pages are static files and never reach this code. It only answers /api/weather, for one 10 km square,
// /api/destination-weather, for published destinations by id, and /api/outlook, the odds of a clear night for
// every night up to three months ahead, for the half-degree square around a rounded point.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (request.method !== 'GET') return new Response('Not found', { status: 404 });
		if (url.pathname === '/api/weather') {
			const cell = cellFrom(url.searchParams);
			if (!cell) return Response.json({ ok: false, reason: 'unavailable' }, { status: 400 });
			const answer = await store(env).forecast(cell);
			return Response.json(answer, { status: answer.ok ? 200 : 503, headers: cache(answer.ok) });
		}
		if (url.pathname === '/api/destination-weather') {
			const ids = idsFrom(url.searchParams);
			if (!ids) return Response.json({ ok: false, reason: 'unavailable' }, { status: 400 });
			const forecasts = await store(env).destinations(ids);
			return Response.json({ ok: true, forecasts }, { headers: cache(Object.values(forecasts).every(({ ok }) => ok)) });
		}
		if (url.pathname === '/api/outlook') {
			const cell = cellFrom(url.searchParams);
			if (!cell) return Response.json({ ok: false, reason: 'unavailable' }, { status: 400 });
			const answer = await store(env).outlook(cell);
			return Response.json(answer, { status: answer.ok ? 200 : 503, headers: cache(answer.ok) });
		}
		return new Response('Not found', { status: 404 });
	}
} satisfies ExportedHandler<Env>;

const cache = (ok: boolean) => ({ 'Cache-Control': ok ? 'public, max-age=900' : 'no-store' });

/**
 * One shared store for recent forecasts and the daily call count.
 * It holds weather for 10 km squares, and nothing about who asked.
 */
export class WeatherStore extends DurableObject<Env> implements Store, OutlookStore {
	private sql = this.ctx.storage.sql;
	private underway = new Map<string, Promise<Answer>>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.sql.exec('CREATE TABLE IF NOT EXISTS forecasts (cell TEXT PRIMARY KEY, fetched_at INTEGER, hours TEXT)');
		this.sql.exec('CREATE TABLE IF NOT EXISTS calls (day TEXT PRIMARY KEY, total INTEGER)');
		this.sql.exec('CREATE TABLE IF NOT EXISTS outlook_runs (key TEXT PRIMARY KEY, fetched_at INTEGER, runs TEXT)');
	}

	async outlook(cell: Cell): Promise<Outlook> {
		return (await outlooksFor([cell], { store: this, fetch: (url) => fetch(url, { signal: AbortSignal.timeout(15_000) }), now: Date.now() })).get(keyOf(cell))!;
	}

	readRuns(key: string): SavedRuns | null {
		const [row] = this.sql.exec<{ fetched_at: number; runs: string }>('SELECT fetched_at, runs FROM outlook_runs WHERE key = ?', key).toArray();
		return row ? { fetchedAt: row.fetched_at, runs: JSON.parse(row.runs) } : null;
	}

	writeRuns(key: string, { fetchedAt, runs }: SavedRuns) {
		this.sql.exec('INSERT OR REPLACE INTO outlook_runs VALUES (?, ?, ?)', key, fetchedAt, JSON.stringify(runs));
		// SEAS5 is kept longest, up to twice its week.
		this.sql.exec('DELETE FROM outlook_runs WHERE fetched_at < ?', fetchedAt - 14 * 24 * 3_600_000);
	}

	async forecast(cell: Cell): Promise<Answer> {
		return (await this.forecasts([cell])).get(keyOf(cell))!;
	}

	destinations(ids: string[]): Promise<Record<string, PlaceAnswer>> {
		return destinationForecasts(ids, weatherPoints.points as WeatherPoints, (cells) => this.forecasts(cells));
	}

	/** Several people asking about one square at once share a single request. */
	private async forecasts(cells: Cell[]): Promise<Map<string, Answer>> {
		const waiting = new Map<string, Promise<Answer>>();
		const needed = new Map<string, Cell>();
		for (const cell of cells) {
			const key = keyOf(cell);
			const current = this.underway.get(key);
			if (current) waiting.set(key, current);
			else needed.set(key, cell);
		}
		if (needed.size) {
			const batch = forecastsFor([...needed.values()], { store: this, fetch: (url) => fetch(url, { signal: AbortSignal.timeout(8_000) }), now: Date.now() });
			for (const key of needed.keys()) {
				const mine = batch.then((found) => found.get(key)!).finally(() => this.underway.delete(key));
				this.underway.set(key, mine);
				waiting.set(key, mine);
			}
		}
		const settled = await Promise.all([...waiting].map(async ([key, answer]): Promise<[string, Answer]> => [key, await answer]));
		return new Map(settled);
	}
	read(cell: string): Forecast | null {
		const [row] = this.sql
			.exec<{ fetched_at: number; hours: string }>('SELECT fetched_at, hours FROM forecasts WHERE cell = ?', cell)
			.toArray();
		return row ? { fetchedAt: row.fetched_at, hours: JSON.parse(row.hours) } : null;
	}

	write(cell: string, { fetchedAt, hours }: Forecast) {
		this.sql.exec('INSERT OR REPLACE INTO forecasts VALUES (?, ?, ?)', cell, fetchedAt, JSON.stringify(hours));
		const dayAgo = fetchedAt - 24 * 3_600_000;
		this.sql.exec('DELETE FROM forecasts WHERE fetched_at < ?', dayAgo);
		this.sql.exec('DELETE FROM calls WHERE day < ?', new Date(dayAgo).toISOString().slice(0, 10));
	}

	callsOn(day: string): number {
		return this.sql.exec<{ total: number }>('SELECT total FROM calls WHERE day = ?', day).toArray()[0]?.total ?? 0;
	}

	addCalls(day: string, calls: number) {
		this.sql.exec(
			'INSERT INTO calls VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET total = total + excluded.total',
			day,
			calls
		);
	}
}
