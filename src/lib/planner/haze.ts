import typicalFile from '#content/states/typical-haze.json' with { type: 'json' };
import type { GeoPoint } from '../core/contracts.ts';
import { PLAN_RULES } from './rules.ts';

// The night's haze, which dims the stars themselves (docs/reports/darkness-haze.md): the forecast's aerosol optical
// depth for the hour, which reaches about 7 days ahead; beyond it, the typical haze for the place and month, from
// NASA's VIIRS Deep Blue maps (pipeline: cosmos_pipeline.states haze); outside India, an assumed value.

export type HazeSource = 'forecast' | 'typical' | 'assumed';
export type Air = {
	/** Aerosol optical depth at 550 nm. */
	haze: number;
	source: HazeSource;
	/** Where people start: nearby lights cost more stars there (PLAN_RULES.darkness.townPenalty). */
	start?: boolean;
	/** Metres above the ground around the place, which puts some of the haze below it. */
	aboveGround?: number;
};

type TypicalFile = { grid: { south: number; west: number; step: number; rows: number; columns: number }; months: Record<string, (number | null)[]> };
const typical = typicalFile as TypicalFile;

/** The month in India (5 h 30 min ahead of universal time), 1 to 12. */
export const indianMonth = (time: Date) => new Date(time.getTime() + 5.5 * 3_600_000).getUTCMonth() + 1;

/** The typical haze at a place in a month, or null outside the map. */
export function typicalHaze(at: GeoPoint, month: number, file: TypicalFile = typical): number | null {
	const { south, west, step, rows, columns } = file.grid;
	const row = Math.floor((at.lat - south) / step);
	const column = Math.floor((at.lon - west) / step);
	if (row < 0 || row >= rows || column < 0 || column >= columns) return null;
	return file.months[String(month)]?.[row * columns + column] ?? null;
}

/** The night's air at a place and moment: the forecast's haze when there is one, else typical, else assumed. */
export function airAt(at: GeoPoint, time: Date, forecastHaze: number | null | undefined, extra: Pick<Air, 'start' | 'aboveGround'> = {}): Air {
	if (forecastHaze !== null && forecastHaze !== undefined && Number.isFinite(forecastHaze)) return { haze: forecastHaze, source: 'forecast', ...extra };
	const usual = typicalHaze(at, indianMonth(time));
	return usual === null ? { haze: PLAN_RULES.darkness.assumedHaze, source: 'assumed', ...extra } : { haze: usual, source: 'typical', ...extra };
}

/** The forecast hour that holds a moment, from forecast hours that start on the hour. */
export function hourAt<T extends { time: string }>(hours: T[] | undefined, moment: Date): T | undefined {
	return hours?.find(({ time }) => Date.parse(time) <= moment.getTime() && moment.getTime() < Date.parse(time) + 3_600_000);
}
