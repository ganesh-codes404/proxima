import clearOdds from '../src/content/clear-odds.json' with { type: 'json' };
import { blendOdds, runsClear, typicalClearPct, WINDOW_HOURS_UTC, type Basis, type ClearOddsFile, type NightWindow } from '../src/lib/weather/odds.ts';
import type { Cell, Store } from './forecast.ts';

// The odds of a clear sky for every night up to three months ahead (docs/reports/forecast-confidence.md).
//
// Three of ECMWF's ensembles, through Open-Meteo, each many runs of the same forecast from slightly different starts:
// its 15-day ensemble (51 runs, hourly), EC46 (51 runs, every 6 hours, 46 days) and SEAS5 (51 runs, every 6 hours,
// months). For each night, the share of runs with a clear window is blended with how often that window is clear at
// that time of year (src/lib/weather/odds.ts). ECMWF made EC46 and SEAS5 open data on 1 October 2025.

export const OUTLOOK_SOURCE = { name: 'ECMWF ensembles, through Open-Meteo', url: 'https://open-meteo.com/' };
export const OUTLOOK_DAYS = 92;

type Source = { basis: Basis; url: (cells: Cell[]) => string; freshFor: number; calls: number; days: number };
const HOUR = 3_600_000;
const place = (cells: Cell[]) => `latitude=${cells.map(({ lat }) => lat).join(',')}&longitude=${cells.map(({ lon }) => lon).join(',')}&timeformat=unixtime`;

/**
 * Each source, how long its answer stays fresh (how often its model runs, near enough), and how many calls one
 * square is counted as: Open-Meteo counts more than 10 variables, or more than 14 days, as several calls, and every
 * run is a variable. These are estimates on the high side.
 */
export const SOURCES: Source[] = [
	{
		basis: 'ensemble',
		days: 15,
		freshFor: 12 * HOUR,
		calls: 12,
		url: (cells) => `https://ensemble-api.open-meteo.com/v1/ensemble?${place(cells)}&models=ecmwf_ifs025&hourly=cloud_cover&forecast_days=15`
	},
	{
		basis: 'extended',
		days: 46,
		freshFor: 24 * HOUR,
		calls: 24,
		url: (cells) => `https://seasonal-api.open-meteo.com/v1/seasonal?${place(cells)}&models=ecmwf_ec46&hourly=cloud_cover&forecast_days=46`
	},
	{
		basis: 'seasonal',
		days: OUTLOOK_DAYS,
		freshFor: 7 * 24 * HOUR,
		calls: 42,
		url: (cells) => `https://seasonal-api.open-meteo.com/v1/seasonal?${place(cells)}&models=ecmwf_seas5&hourly=cloud_cover&forecast_days=${OUTLOOK_DAYS}`
	}
];

/** The outlook stops asking once the day's calls pass this, leaving the rest for the hourly forecast. */
export const OUTLOOK_STOPS_AT = 5_000;
/** Squares in one request. */
export const MOST_PER_REQUEST = 20;

/** Runs kept from an answer: only the hours a night window reads, by universal time. Each row is one run. */
export type Runs = { times: number[]; runs: (number | null)[][] };
export type SavedRuns = { fetchedAt: number; runs: Runs };

export interface OutlookStore extends Pick<Store, 'callsOn' | 'addCalls'> {
	readRuns(key: string): SavedRuns | null;
	writeRuns(key: string, saved: SavedRuns): void;
}

export type WindowOdds = {
	/** The odds of a clear window, percent: the usual share moved towards what the runs say. */
	clearPct: number;
	/** How often this window is clear at this time of year, 2017 to 2025, percent. */
	typicalPct: number | null;
	/** The share of runs with a clear window, percent, or null when no forecast reaches. */
	runsPct: number | null;
	runs: number;
	basis: Basis | 'typical';
};
export type NightOdds = { date: string; daysAhead: number; evening: WindowOdds | null; beforeDawn: WindowOdds | null };
export type Outlook =
	| { ok: true; asOf: string; cell: Cell; forecasts: Partial<Record<Basis, string>>; nights: NightOdds[] }
	| { ok: false; reason: 'limit-reached' | 'unavailable' };

/** The outlook's square: half a degree, about 55 km, about the size of EC46's own grid. */
export const outlookCell = ({ lat, lon }: Cell): Cell => ({ lat: Math.round(lat * 2) / 2, lon: Math.round(lon * 2) / 2 });
const keyOf = (cell: Cell, basis: Basis) => `${basis}:${cell.lat},${cell.lon}`;

/** The night windows' hours, as universal time: those any window reads, from hourly or six-hourly answers. */
const WANTED = new Set([0, 15, 16, 17, 18, 21, 22, 23]);

/** One answer's runs: the control and every member, at the wanted hours. Null for a malformed answer. */
export function readRuns(answer: unknown): Runs | null {
	const hourly = (answer as { hourly?: Record<string, unknown> } | null)?.hourly;
	const time = hourly?.time;
	if (!hourly || !Array.isArray(time)) return null;
	const names = Object.keys(hourly).filter((name) => name === 'cloud_cover' || /^cloud_cover_member\d+$/.test(name));
	if (names.length < 5 || !names.every((name) => Array.isArray(hourly[name]) && (hourly[name] as unknown[]).length === time.length)) return null;
	const keep = time.flatMap((t, i) => (typeof t === 'number' && WANTED.has(new Date(t * 1000).getUTCHours()) ? [i] : []));
	return {
		times: keep.map((i) => time[i] as number),
		runs: names.map((name) => keep.map((i) => {
			const v = (hourly[name] as unknown[])[i];
			return typeof v === 'number' && Number.isFinite(v) ? v : null;
		}))
	};
}

/** India date, YYYY-MM-DD, of a moment. */
const indiaDate = (time: number) => new Date(time + 5.5 * HOUR).toISOString().slice(0, 10);
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * HOUR).toISOString().slice(0, 10);

/**
 * The hours a window reads for the night that starts on an India date, in universal time. Hourly answers: the window's
 * own hours. Six-hourly answers (EC46, SEAS5): the evening reads 18:00 (11:30 pm in India); before dawn reads 18:00
 * and the next 00:00 (5:30 am), because no six-hourly step falls inside it.
 */
export function windowTimes(date: string, window: NightWindow, sixHourly: boolean): number[] {
	const day = Date.parse(`${date}T00:00:00Z`) / 1000;
	if (!sixHourly) return WINDOW_HOURS_UTC[window].map((h) => day + h * 3600);
	return window === 'evening' ? [day + 18 * 3600] : [day + 18 * 3600, day + 24 * 3600];
}

/** Each run's cloud over a window, or null for a run with any hour missing. */
function windowRuns(runs: Runs, times: number[]): (number | null)[][] {
	const at = times.map((t) => runs.times.indexOf(t));
	if (at.some((i) => i < 0)) return [];
	return runs.runs.map((run) => at.map((i) => run[i] ?? null));
}

/** The odds for every night from tonight to OUTLOOK_DAYS ahead, from whichever forecasts reach each night. */
export function nightsFrom(found: Partial<Record<Basis, Runs>>, cell: Cell, now: number, file: ClearOddsFile = clearOdds as unknown as ClearOddsFile): NightOdds[] {
	const today = indiaDate(now);
	// Before 6 am in India, "tonight" is still last night.
	const first = new Date(now + 5.5 * HOUR).getUTCHours() < 6 ? addDays(today, -1) : today;
	const nights: NightOdds[] = [];
	for (let daysAhead = 0; daysAhead < OUTLOOK_DAYS; daysAhead++) {
		const date = addDays(first, daysAhead);
		const odds = (window: NightWindow): WindowOdds | null => {
			const typicalPct = typicalClearPct(file, cell, date, window);
			for (const basis of ['ensemble', 'extended', 'seasonal'] as Basis[]) {
				const runs = found[basis];
				if (!runs) continue;
				const share = runsClear(windowRuns(runs, windowTimes(date, window, basis !== 'ensemble')));
				if (!share) continue;
				return { clearPct: Math.round(blendOdds(share.pct, typicalPct, daysAhead, basis)!), typicalPct: round(typicalPct), runsPct: Math.round(share.pct), runs: share.runs, basis };
			}
			return typicalPct === null ? null : { clearPct: Math.round(typicalPct), typicalPct: round(typicalPct), runsPct: null, runs: 0, basis: 'typical' };
		};
		nights.push({ date, daysAhead, evening: odds('evening'), beforeDawn: odds('beforeDawn') });
	}
	return nights;
}

const round = (x: number | null) => (x === null ? null : Math.round(x));

type Deps = { store: OutlookStore; fetch: (url: string) => Promise<Response>; now: number };

/**
 * Outlooks for squares. Each source's saved runs are reused while fresh; the rest are asked for together while the
 * day's calls allow. A source that fails keeps its older runs for up to twice its freshness, else is left out, and
 * the outlook stands on the others and the usual weather.
 */
export async function outlooksFor(asked: Cell[], { store, fetch, now }: Deps): Promise<Map<string, Outlook>> {
	const cells = [...new Map(asked.map((c) => outlookCell(c)).map((c) => [`${c.lat},${c.lon}`, c])).values()];
	const found = new Map<string, Partial<Record<Basis, SavedRuns>>>(cells.map((c) => [`${c.lat},${c.lon}`, {}]));
	const day = new Date(now).toISOString().slice(0, 10);
	let limited = false;
	for (const source of SOURCES) {
		const needed: Cell[] = [];
		for (const cell of cells) {
			const saved = store.readRuns(keyOf(cell, source.basis));
			if (saved && now - saved.fetchedAt < source.freshFor) found.get(`${cell.lat},${cell.lon}`)![source.basis] = saved;
			else {
				if (saved && now - saved.fetchedAt < 2 * source.freshFor) found.get(`${cell.lat},${cell.lon}`)![source.basis] = saved;
				needed.push(cell);
			}
		}
		for (let start = 0; start < needed.length; start += MOST_PER_REQUEST) {
			const group = needed.slice(start, start + MOST_PER_REQUEST);
			if (store.callsOn(day) + source.calls * group.length > OUTLOOK_STOPS_AT) {
				limited = true;
				break;
			}
			store.addCalls(day, source.calls * group.length);
			const answers = await fetch(source.url(group))
				.then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Open-Meteo answered ${r.status}`))))
				.then((a: unknown) => (group.length === 1 && !Array.isArray(a) ? [a] : Array.isArray(a) && a.length === group.length ? a : null))
				.catch(() => null);
			group.forEach((cell, i) => {
				const runs = answers ? readRuns(answers[i]) : null;
				if (!runs) return;
				const saved = { fetchedAt: now, runs };
				store.writeRuns(keyOf(cell, source.basis), saved);
				found.get(`${cell.lat},${cell.lon}`)![source.basis] = saved;
			});
		}
	}
	const result = new Map<string, Outlook>();
	for (const cell of asked) {
		const square = outlookCell(cell);
		const saved = found.get(`${square.lat},${square.lon}`)!;
		const bases = Object.keys(saved) as Basis[];
		const outlook: Outlook =
			!bases.length && limited
				? { ok: false, reason: 'limit-reached' }
				: {
						ok: true,
						asOf: new Date(now).toISOString(),
						cell: square,
						forecasts: Object.fromEntries(bases.map((b) => [b, new Date(saved[b]!.fetchedAt).toISOString()])),
						nights: nightsFrom(Object.fromEntries(bases.map((b) => [b, saved[b]!.runs])), square, now)
					};
		result.set(`${cell.lat},${cell.lon}`, outlook);
	}
	return result;
}
