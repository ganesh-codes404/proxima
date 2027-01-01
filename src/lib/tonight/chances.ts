import type { GeoPoint, HourWeather } from '../core/contracts.ts';
import type { NightOdds } from '../weather/client.ts';
import { CLEAR_CLOUD_PCT, FORECAST_SKILL, forecastClearPct, inTen, typicalClearPct, WINDOW_HOURS_UTC, type ClearOddsFile, type NightWindow } from '../weather/odds.ts';

// The chance of a clear sky for a night, in words, and what it rests on (docs/reports/forecast-confidence.md):
// tonight to a week ahead, the four weather models, set against how their forecasts did on every night of 2025;
// further ahead, ECMWF's ensembles, weighed less the further they reach; beyond them, how often that date is clear.
// It never says a night will be clear.

export type Basis = 'forecast' | 'ensemble' | 'extended' | 'seasonal' | 'typical';
export type Chance = {
	/** The chance of a clear window, percent. */
	pct: number;
	window: NightWindow;
	basis: Basis;
	/** How often this window is clear at this time of year, 2017 to 2025, percent. */
	typicalPct: number | null;
	daysAhead: number;
	/** How far apart the weather models are on the window's cloud, percentage points, when known. */
	spread: number | null;
};

export const windowWords: Record<NightWindow, { name: string; hours: string }> = {
	evening: { name: 'evening', hours: '8:30 pm to 12:30 am' },
	beforeDawn: { name: 'sky before dawn', hours: '2:30 am to 5:30 am' }
};

/** The weather models disagree this much or more, and the chance says so. */
export const DISAGREE_PCT = 40;
/** The forecast is used for this many days ahead; past that, the outlook. Its odds were fitted to day 7. */
export const FORECAST_UP_TO_DAYS = 7;

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** From the hourly forecast, for the night that starts on `date`. Null unless the forecast has every hour of the window. */
export function forecastChance(hours: HourWeather[], file: ClearOddsFile | null, at: GeoPoint, date: string, today: string, window: NightWindow): Chance | null {
	const day = Date.parse(`${date}T00:00:00Z`);
	const found = WINDOW_HOURS_UTC[window].map((h) => hours.find((hour) => Date.parse(hour.time) === day + h * 3_600_000));
	if (found.some((hour) => !hour || typeof hour.cloudPct !== 'number')) return null;
	const cloud = found.reduce((sum, hour) => sum + hour!.cloudPct!, 0) / found.length;
	const spreads = found.map((hour) => hour!.cloudSpreadPct).filter((v): v is number => typeof v === 'number');
	const typical = typicalClearPct(file, at, date, window);
	const daysAhead = daysBetween(today, date);
	return {
		pct: Math.round(forecastClearPct(cloud, typical, daysAhead)),
		window,
		basis: 'forecast',
		typicalPct: typical === null ? null : Math.round(typical),
		daysAhead,
		spread: spreads.length ? Math.max(...spreads) : null
	};
}

/** From the outlook's night, for one window. */
export function outlookChance(night: NightOdds | undefined, window: NightWindow): Chance | null {
	const odds = night?.[window];
	if (!night || !odds) return null;
	return { pct: odds.clearPct, window, basis: odds.basis, typicalPct: odds.typicalPct, daysAhead: night.daysAhead, spread: null };
}

/** How often this date is clear here: no forecast at all. */
export function typicalChance(file: ClearOddsFile | null, at: GeoPoint, date: string, today: string, window: NightWindow): Chance | null {
	const typical = typicalClearPct(file, at, date, window);
	if (typical === null) return null;
	return { pct: Math.round(typical), window, basis: 'typical', typicalPct: Math.round(typical), daysAhead: daysBetween(today, date), spread: null };
}

/** The best chance there is for a night: the forecast up to a week ahead, then the outlook, then the usual odds. */
export function chanceFor(input: {
	hours: HourWeather[];
	outlook: NightOdds[] | null;
	file: ClearOddsFile | null;
	at: GeoPoint;
	date: string;
	today: string;
	window: NightWindow;
}): Chance | null {
	const { hours, outlook, file, at, date, today, window } = input;
	const ahead = daysBetween(today, date);
	if (ahead < 0) return null;
	return (
		(ahead <= FORECAST_UP_TO_DAYS ? forecastChance(hours, file, at, date, today, window) : null) ??
		outlookChance(outlook?.find((night) => night.date === date), window) ??
		typicalChance(file, at, date, today, window)
	);
}

/** The window people are most likely to go out for: the evening, unless the hours before dawn are much likelier clear. */
export function bestWindow(evening: Chance | null, beforeDawn: Chance | null): Chance | null {
	if (!evening) return beforeDawn;
	if (!beforeDawn) return evening;
	return beforeDawn.pct >= evening.pct + 20 ? beforeDawn : evening;
}

/** How often a forecast that called a night clear turned out clear, in 2025, at this many days ahead. */
export const rightWhenClear = (daysAhead: number) => FORECAST_SKILL.saidClearWasClear[Math.min(FORECAST_SKILL.saidClearWasClear.length - 1, Math.max(0, daysAhead))] ?? null;

/** "8 in 10", "chance of a clear evening", and what it rests on, in a sentence. */
export function chanceWords(chance: Chance): { odds: string; label: string; note: string } {
	const odds = inTen(chance.pct);
	const label = `chance of a clear ${windowWords[chance.window].name}`;
	const usual = chance.typicalPct === null ? '' : ` The usual for this date is ${inTen(chance.typicalPct)}.`;
	switch (chance.basis) {
		case 'forecast': {
			const right = rightWhenClear(chance.daysAhead);
			const record = chance.pct >= 50 && right !== null ? ` When the forecast called a night clear this far ahead in 2025, it was right ${Math.round(right * 10)} times in 10.` : '';
			const disagree = chance.spread !== null && chance.spread >= DISAGREE_PCT ? ' The models disagree about this night, so it could go either way.' : '';
			return { odds, label, note: `From four weather models, weighed by how their forecasts did on every night of 2025.${record}${disagree}` };
		}
		case 'ensemble':
			return { odds, label, note: `From the 51 runs of ECMWF’s two-week forecast, counting for less the further ahead.${usual}` };
		case 'extended':
		case 'seasonal':
			return { odds, label, note: `Mostly how often this date is clear here: no forecast knows one night’s cloud this far ahead, so ECMWF’s long-range runs move it only a little.` };
		case 'typical':
			return { odds, label, note: `How often this date is clear here, from satellite records of 2017 to 2025. Not a forecast.` };
	}
}

/** A night is "clear" with this much cloud or less, in the verdict, the odds and the records alike. */
export { CLEAR_CLOUD_PCT };
