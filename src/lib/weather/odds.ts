import skillFile from '#content/forecast-skill.json' with { type: 'json' };
import type { GeoPoint } from '../core/contracts.ts';

// The odds of a clear night, from today to months ahead (docs/reports/forecast-confidence.md).
//
// Two things are combined. How often the sky is clear here at this time of year, from satellite records of 2017 to
// 2025 (src/content/clear-odds.json). And what the forecast's many runs say for this night: ECMWF's ensemble for 15
// days, its EC46 for 46 days and its SEAS5 for months (worker/outlook.ts). The further ahead, the less a forecast
// knows, so the more the usual weather counts. Days 0 to 7 are set from how 2025's forecasts did against the
// satellite record. Beyond that the weights are a judgement, kept low on purpose, until the outlooks served are
// checked against what happened. No forecast knows the sky months ahead: there the odds are the usual weather's.

/** The night windows, as in the climatology: 8:30 pm to 12:30 am and 2:30 am to 5:30 am, India time. */
export type NightWindow = 'evening' | 'beforeDawn';
export const WINDOW_HOURS_UTC: Record<NightWindow, number[]> = { evening: [15, 16, 17, 18], beforeDawn: [21, 22, 23] };
/** A run, or an hour, is clear with this much cloud or less: the same cut-off as the verdict and the climatology. */
export const CLEAR_CLOUD_PCT = 30;

export type ClearOddsFile = { data: Record<string, number[][]> };

export const loadClearOdds = async () => (await import('#content/clear-odds.json')).default as unknown as ClearOddsFile;

/** The day of the year of an India date, 0 to 364: 31 December of a leap year counts as 30 December. */
export function dayOfYear(date: string): number {
	const [year, month, day] = date.split('-').map(Number) as [number, number, number];
	return Math.min(364, Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000));
}

/**
 * The percent of nights that are clear in this window, at this place, around this date, from 2017 to 2025. Read
 * between the file's 24 points through the year by a straight line. Null where there is no record.
 */
export function typicalClearPct(file: ClearOddsFile | null, { lat, lon }: GeoPoint, date: string, window: NightWindow): number | null {
	const values = file?.data[`${Math.floor(lat)},${Math.floor(lon)}`]?.[window === 'evening' ? 0 : 1];
	if (!values?.length) return null;
	const n = values.length;
	const at = (dayOfYear(date) * n) / 365 - 0.5;
	const below = Math.floor(at);
	const share = at - below;
	const a = values[((below % n) + n) % n]!;
	const b = values[(((below + 1) % n) + n) % n]!;
	return a + (b - a) * share;
}

export type Basis = 'ensemble' | 'extended' | 'seasonal';

/**
 * How much a forecast's runs count against the usual weather, 0 to 1, by days ahead. Day 0 is tonight.
 * Days 0 to 7 follow how fast the four models' skill fell in 2025 (TRUST_BY_DAY). Days 8 to 15 go down in a straight
 * line to LAST_ENSEMBLE_TRUST at day 15. EC46 and SEAS5 move the usual odds a tenth of the way at most: a judgement,
 * because no forecast of cloud for one night weeks ahead has shown much skill.
 */
export function trust(daysAhead: number, basis: Basis): number {
	const day = Math.max(0, Math.round(daysAhead));
	if (basis === 'seasonal') return day <= 60 ? 0.03 : 0;
	if (basis === 'extended') return day <= 21 ? 0.1 : day <= 30 ? 0.05 : 0.03;
	const known = TRUST_BY_DAY[day];
	if (known !== undefined) return known;
	const last = TRUST_BY_DAY.at(-1)!;
	const steps = 15 - (TRUST_BY_DAY.length - 1);
	return Math.max(LAST_ENSEMBLE_TRUST, last - ((day - (TRUST_BY_DAY.length - 1)) * (last - LAST_ENSEMBLE_TRUST)) / steps);
}

export const LAST_ENSEMBLE_TRUST = 0.1;

/** The odds of a clear night: the usual share, moved towards what the forecast's runs say by how much they count. */
export function blendOdds(runsClearPct: number | null, typicalPct: number | null, daysAhead: number, basis: Basis): number | null {
	if (runsClearPct === null) return typicalPct;
	if (typicalPct === null) return runsClearPct;
	const w = trust(daysAhead, basis);
	return typicalPct + w * (runsClearPct - typicalPct);
}

/** The share of runs, in percent, whose window is clear: a run's mean cloud over the window at or under the cut-off. */
export function runsClear(runs: (number | null)[][]): { pct: number; runs: number } | null {
	const usable = runs.filter((values) => values.length > 0 && values.every((v) => typeof v === 'number' && Number.isFinite(v))) as number[][];
	if (usable.length < 5) return null;
	const clear = usable.filter((values) => values.reduce((a, b) => a + b, 0) / values.length <= CLEAR_CLOUD_PCT).length;
	// Half a run either way, so 51 of 51 never reads as certain.
	return { pct: (100 * (clear + 0.5)) / (usable.length + 1), runs: usable.length };
}

/** Plain words for odds: "9 in 10". Rounded to the nearest tenth, never "0 in 10" or "10 in 10". */
export function inTen(pct: number): string {
	return `${Math.min(9, Math.max(1, Math.round(pct / 10)))} in 10`;
}

export type ForecastSkill = { calibration: number[][]; skill: number[]; saidClearWasClear: (number | null)[]; saidCloudyWasCloudy: (number | null)[] };
export const FORECAST_SKILL = skillFile as unknown as ForecastSkill;

/** Weights for days 0 to 7: 0.9 tonight, then down as the four models' skill fell in 2025 (FORECAST_SKILL.skill). */
export const TRUST_BY_DAY: number[] = FORECAST_SKILL.skill.map((skill) => Math.round((90 * Math.max(0, skill)) / FORECAST_SKILL.skill[0]!) / 100);

/**
 * The odds of a clear window from the hourly forecast: the mean of the four models' cloud over the window, set against
 * how 2025's forecasts at the same lead did against the satellite record, and the usual share for the date
 * (research/forecast-check). Days past 7 use day 7's numbers. With no usual share, an even half. Kept between 1 and 99.
 */
export function forecastClearPct(cloudPct: number, typicalPct: number | null, daysAhead: number, skill: ForecastSkill = FORECAST_SKILL): number {
	const [a, b, c] = skill.calibration[Math.min(skill.calibration.length - 1, Math.max(0, Math.round(daysAhead)))]!;
	const u = Math.min(0.99, Math.max(0.01, (typicalPct ?? 50) / 100));
	const z = a! + (b! * cloudPct) / 100 + c! * Math.log(u / (1 - u));
	// Never certain either way: one night in a hundred goes against any forecast.
	return Math.min(99, Math.max(1, 100 / (1 + Math.exp(-z))));
}
