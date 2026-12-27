import { PLAN_RULES } from './rules.ts';
import type { Category, Factor, FactorName, Goal, Weights } from './types.ts';

// Combining factors into a range, and ranking (docs/PLANNING_ENGINE.md, section 10).

const { rank: RULES } = PLAN_RULES;
export type FullWeights = Record<FactorName, number>;

/** The goal's preset, with any weights the person chose, scaled to add up to 1. An event goal takes its share first. */
export function weightsFor(goal: Goal, chosen: Partial<Weights> = {}): FullWeights {
	const preset =
		goal === 'milky-way' || goal === 'meteors' ? RULES.presets.darkest : goal === 'moon-and-planets' ? RULES.presets.moonAndPlanets : RULES.presets.balanced;
	const merged = { ...preset, ...chosen };
	const total = merged.darkness + merged.weather + merged.travel + merged.horizon;
	const event = typeof goal === 'object' ? RULES.eventWeight : 0;
	const scale = (1 - event) / total;
	return {
		darkness: merged.darkness * scale,
		weather: merged.weather * scale,
		travel: merged.travel * scale,
		horizon: merged.horizon * scale,
		event
	};
}

/** low = Σ weight × low, high = Σ weight × high. */
export function combine(factors: Factor[], weights: FullWeights): { low: number; high: number } {
	let low = 0;
	let high = 0;
	for (const { name, range } of factors) {
		low += weights[name] * range[0];
		high += weights[name] * range[1];
	}
	return { low, high };
}

/** Decision D8, on clear-road minutes. */
export const categoryOf = (minutes: number): Category =>
	minutes <= RULES.quickUpTo ? 'quick-escape' : minutes < PLAN_RULES.travel.stayFrom ? 'worth-the-drive' : 'destination-experience';

export type Ranked = { score: { low: number; high: number }; minutes: number; unknowns: number; destinationId: string; night: string };

/**
 * The low end, so what we know for sure, then the high end, then the shorter trip, then fewer unconfirmed facts,
 * so a place with unknowns never wins a tie against one whose facts are known, then the id, then the earlier night.
 */
export function compareRanked(a: Ranked, b: Ranked): number {
	return (
		b.score.low - a.score.low ||
		b.score.high - a.score.high ||
		a.minutes - b.minutes ||
		a.unknowns - b.unknowns ||
		(a.destinationId < b.destinationId ? -1 : a.destinationId > b.destinationId ? 1 : 0) ||
		(a.night < b.night ? -1 : a.night > b.night ? 1 : 0)
	);
}
