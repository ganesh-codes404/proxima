import type { BodyPosition, Destination } from '../core/contracts.ts';
import { glowBand } from '../map/glow.ts';
import { BRIGHTEST, faintestStar, skyMagnitude } from './darkness.ts';
import { PLAN_RULES } from './rules.ts';

// Setting the darkness model against what people saw (docs/ROADMAP.md, Phase 9). Two kinds of evidence:
// Globe at Night's observations (the faintest of its star charts that matched the sky, and sky-meter readings),
// and what a Cosmos visitor saw at a destination (`skySeen`). Never used by the app's screens.

const { darkness: RULES } = PLAN_RULES;

/** One Globe at Night observation, as the pipeline's skycheck step keeps it. */
export type Observation = { lat: number; lon: number; ut: string; chart: number | null; meter: number | null; atlas: number };

/** The Sun this far below the horizon or lower: astronomical twilight is over. */
export const DARK_SUN = -18;

/** Why an observation cannot be set against a moonless sky, or null when it can. */
export function unfit(sun: Pick<BodyPosition, 'altitude'>, moon: Pick<BodyPosition, 'altitude'>): 'twilight' | 'moon-up' | null {
	if (sun.altitude > DARK_SUN) return 'twilight';
	return moon.altitude > 0 ? 'moon-up' : null;
}

/** What the model expects at a place with this atlas value and no Moon. */
export function expected(atlas: number) {
	const sky = RULES.naturalSky + Math.max(0, atlas);
	return {
		/** A sky meter's reading, magnitudes per square arcsecond. */
		meter: skyMagnitude(sky),
		/** The faintest star overhead, or null where the sky is brighter than Crumey's approximation covers. */
		chart: sky > BRIGHTEST ? null : faintestStar(sky * 1e-3, RULES.fieldFactor),
		band: glowBand(atlas)
	};
}

const median = (values: number[]) => quantile(values, 0.5);
export function quantile(values: number[], q: number): number {
	const sorted = values.toSorted((a, b) => a - b);
	const at = (sorted.length - 1) * q;
	const below = Math.floor(at);
	return sorted[below]! + (sorted[Math.min(below + 1, sorted.length - 1)]! - sorted[below]!) * (at - below);
}

export type Place = {
	lat: number;
	lon: number;
	atlas: number;
	band: number;
	observations: number;
	years: number[];
	/** Observed minus expected, the middle of this place's observations. Positive: darker than the model says. */
	meter: { observed: number; expected: number; difference: number; count: number } | null;
	chart: { observed: number; expected: number; difference: number; count: number } | null;
	/** Chart answers where the model has no star to compare, because the sky is past Crumey's range. */
	chartsBeyondModel: number;
};

/**
 * Fit observations grouped by place (their file keeps positions to 0.01°), so one place observed hundreds of
 * times counts once. Each place gives the middle of its observations.
 */
export function byPlace(observations: Observation[]): Place[] {
	const groups = new Map<string, Observation[]>();
	for (const o of observations) {
		const key = `${o.lat.toFixed(2)},${o.lon.toFixed(2)}`;
		groups.set(key, [...(groups.get(key) ?? []), o]);
	}
	return [...groups.values()].map((group) => {
		const atlas = median(group.map(({ atlas }) => atlas));
		const model = expected(atlas);
		const meters = group.flatMap(({ meter }) => (meter === null ? [] : [meter]));
		const charts = group.flatMap(({ chart }) => (chart === null ? [] : [chart]));
		const compare = (values: number[], model: number | null) => {
			if (!values.length || model === null) return null;
			const observed = median(values);
			return { observed, expected: model, difference: observed - model, count: values.length };
		};
		return {
			lat: group[0]!.lat,
			lon: group[0]!.lon,
			atlas,
			band: model.band,
			observations: group.length,
			years: [...new Set(group.map(({ ut }) => Number(ut.slice(0, 4))))].toSorted(),
			meter: compare(meters, model.meter),
			chart: compare(charts, model.chart),
			chartsBeyondModel: model.chart === null ? charts.length : 0
		};
	});
}

export type Spread = { places: number; middle: number; low: number; high: number } | null;
/** The middle difference across places, with the middle half of them between low and high. */
export function spread(differences: number[]): Spread {
	if (!differences.length) return null;
	return { places: differences.length, middle: median(differences), low: quantile(differences, 0.25), high: quantile(differences, 0.75) };
}

// Visits. The atlas authors' levels: at levels 1 and 2 the Milky Way should be plain, at 3 faint (the sky is
// degraded overhead), and from 4 it is lost (Falchi and others 2016; src/lib/map/glow.ts).
const SEEN = ['milky-way-clear', 'milky-way-faint', 'milky-way-not-seen'] as const;
export type Seen = (typeof SEEN)[number];
export const expectedSeen = (band: number): Seen => (band <= 2 ? 'milky-way-clear' : band === 3 ? 'milky-way-faint' : 'milky-way-not-seen');

export type Visit = { id: string; name: string; checkedOn: string; seen: Seen; band: number; expected: Seen; verdict: 'agrees' | 'darker' | 'brighter' };

/**
 * Every destination where a visitor recorded the Milky Way, against the atlas level there: from the region's
 * darkness data where the pipeline has run, otherwise from the record's own `skyGlow`.
 */
export function visits(destinations: Destination[], atlasOf: (id: string) => number | null): Visit[] {
	return destinations.flatMap((destination) => {
		const fact = destination.skySeen;
		const atlas = atlasOf(destination.id);
		const band = atlas === null ? (destination.skyGlow?.value.band ?? null) : glowBand(atlas);
		if (fact.value === null || fact.method !== 'visited' || band === null) return [];
		const want = expectedSeen(band);
		const [seen, model] = [SEEN.indexOf(fact.value), SEEN.indexOf(want)];
		return [
			{
				id: destination.id,
				name: destination.name,
				checkedOn: fact.checkedOn,
				seen: fact.value,
				band,
				expected: want,
				verdict: seen === model ? 'agrees' : seen < model ? 'darker' : 'brighter'
			}
		];
	});
}
