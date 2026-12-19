import { DurableObject } from 'cloudflare:workers';
import { cellFrom, forecastFor, type Answer, type Cell, type Forecast, type Store } from './forecast.ts';

type Env = { WEATHER: DurableObjectNamespace<WeatherStore> };

// Pages are static files and never reach this code. It only answers /api/weather.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.pathname !== '/api/weather' || request.method !== 'GET') return new Response('Not found', { status: 404 });
		const cell = cellFrom(url.searchParams);
		if (!cell) return Response.json({ ok: false, reason: 'unavailable' }, { status: 400 });

		const answer = await env.WEATHER.get(env.WEATHER.idFromName('india')).forecast(cell);
		return Response.json(answer, {
			status: answer.ok ? 200 : 503,
			headers: { 'Cache-Control': answer.ok ? 'public, max-age=900' : 'no-store' }
		});
	}
} satisfies ExportedHandler<Env>;

/**
 * One shared store for recent forecasts and the daily call count.
 * It holds weather for 10 km squares, and nothing about who asked.
 */
export class WeatherStore extends DurableObject<Env> implements Store {
	private sql = this.ctx.storage.sql;
	private underway = new Map<string, Promise<Answer>>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.sql.exec('CREATE TABLE IF NOT EXISTS forecasts (cell TEXT PRIMARY KEY, fetched_at INTEGER, hours TEXT)');
		this.sql.exec('CREATE TABLE IF NOT EXISTS calls (day TEXT PRIMARY KEY, total INTEGER)');
	}

	/** Several people asking about one square at once share a single request. */
	forecast(cell: Cell): Promise<Answer> {
		const key = `${cell.lat},${cell.lon}`;
		const current = this.underway.get(key);
		if (current) return current;
		const fresh = forecastFor(cell, {
			store: this,
			fetch: (url) => fetch(url, { signal: AbortSignal.timeout(8_000) }),
			now: Date.now()
		}).finally(() => this.underway.delete(key));
		this.underway.set(key, fresh);
		return fresh;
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
