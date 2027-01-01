import type { GeoPoint } from '../core/contracts.ts';
import { nightOf } from '../core/night.ts';
import { loadClearOdds, typicalClearPct, type ClearOddsFile } from '../weather/odds.ts';

// How often the sky has been clear, from NASA POWER's satellite records for 2017 to 2025, read in a 31-day window
// around each date (src/content/clear-odds.json, docs/reports/forecast-confidence.md). Not a forecast. It replaced
// the monthly table of 2021 to 2025 on 30 December 2026: on held-out years it predicted better, and 2017 is when
// the satellite over the Indian Ocean changed, so earlier years are left out.
export const CLEAR_NIGHTS_SOURCE = { name: 'NASA POWER', url: 'https://power.larc.nasa.gov/', years: '2017 to 2025' };

/** For each one-degree square: how often the evening and the hours before dawn are clear, through the year. */
export type ClearNights = ClearOddsFile;

export const loadClearNights: () => Promise<ClearNights> = loadClearOdds;

/**
 * The percent of nights that are clear here at this time of year, or null where there is no record. Times between
 * 1 am and 9 am count as before dawn of the night that started the evening before; the rest as the evening.
 */
export function clearPct(records: ClearNights | null, at: GeoPoint, time: Date): number | null {
	const hour = new Date(time.getTime() + 5.5 * 3_600_000).getUTCHours();
	const pct = typicalClearPct(records, at, nightOf(time), hour >= 1 && hour < 9 ? 'beforeDawn' : 'evening');
	return pct === null ? null : Math.round(pct);
}
