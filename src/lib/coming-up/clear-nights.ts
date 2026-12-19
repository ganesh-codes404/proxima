import type { GeoPoint } from '../core/contracts.ts';
import { indiaDate } from '../core/night.ts';

// How often the sky has been clear, from satellite records for 2021 to 2025. Not a forecast.
export const CLEAR_NIGHTS_SOURCE = { name: 'NASA POWER', url: 'https://power.larc.nasa.gov/' };

/** For each one-degree square: the percent of clear nights, January to December, in the evening and before dawn. */
export type ClearNights = Record<string, number[][]>;

export const loadClearNights = async () => (await import('#content/clear-nights.json')).default as ClearNights;

/** The percent of nights that are clear here at this time of year, or null where there is no record. */
export function clearPct(records: ClearNights | null, { lat, lon }: GeoPoint, time: Date): number | null {
	const square = records?.[`${Math.floor(lat)},${Math.floor(lon)}`];
	const month = Number(indiaDate(time).slice(5, 7)) - 1;
	const hour = new Date(time.getTime() + 5.5 * 3_600_000).getUTCHours();
	return square?.[hour >= 1 && hour < 9 ? 1 : 0]?.[month] ?? null;
}
