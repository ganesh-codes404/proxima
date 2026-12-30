import type { GeoPoint } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';
import { glowBand, NATURAL_SKY } from '../map/glow.ts';
import { darknessLevel, darknessMoment, type DarknessLevel } from '../planner/darkness.ts';

// The best places Cosmos found for a night out in the six states, from pipeline/cosmos_pipeline/spots.py. Nobody
// has checked any of them: the app says so first, every time it shows one.

export type BestSpot = {
	name: string;
	/** Other names, joined by |. */
	others: string;
	kind: string;
	lat: number;
	lon: number;
	district: string;
	state: string;
	heightM: number | null;
	/** The 2025 sky glow, mcd per square metre, and how much it grew since 2014 (already counted in glow; 1 for none). */
	glow: number;
	growth: number;
	/** The second model, Hotham's rule on 2025 light, mcd per square metre: with glow, the two ends of a range. */
	second: number | null;
	/** The land's average height all round, and its highest toward the south, in degrees. */
	landMean: number;
	southMost: number;
	/** Km in a straight line to the nearest road or track the map shows, and to the nearest proper road. */
	roadKm: number;
	pavedKm: number | null;
	clearPct: number | null;
	haze: number | null;
};
export type SpotsFile = { notChecked: string; method: string; spots: BestSpot[] };

export const loadBestSpots = async () => (await import('#content/states/spots.json')).default as unknown as SpotsFile;

/** The darkness words for a best spot, from the low end of its moonless range, as for any place. */
export function spotLevel({ glow, second }: Pick<BestSpot, 'glow' | 'second'>): DarknessLevel {
	const atlas = { brightness: glow, timesNatural: glow / NATURAL_SKY, band: glowBand(glow), second, change: null };
	return darknessLevel(darknessMoment(atlas, null).moonless.low);
}

/** Best spots within `km` of a point, nearest first, each with its distance in a straight line. */
export function spotsNear(spots: BestSpot[], at: GeoPoint, km = 150, most = 6): (BestSpot & { km: number })[] {
	return spots
		.map((spot) => ({ ...spot, km: kmBetween(at, { lat: spot.lat, lon: spot.lon }) }))
		.filter((spot) => spot.km <= km && spot.km > 0.5)
		.toSorted((a, b) => a.km - b.km)
		.slice(0, most);
}

/** What makes a spot good, in plain words, one line each. */
export function spotWhy(spot: BestSpot): string[] {
	const why: string[] = [];
	why.push(spot.southMost <= 3 ? 'Open to the south, where the Milky Way’s centre rides.' : `The land rises to ${Math.round(spot.southMost)}° toward the south.`);
	if (spot.landMean <= 1) why.push('Open almost all round.');
	why.push(
		spot.roadKm <= 0.3
			? 'The map shows a road or track right by it.'
			: `The map’s nearest road or track is ${spot.roadKm.toLocaleString('en-IN', { maximumFractionDigits: 1 })} km away in a straight line: expect a walk.`
	);
	if (spot.growth >= 1.5) why.push(`Town light here is about ${growthWords(spot.growth)} what it was in 2014, by satellite. That is counted.`);
	return why;
}

/** A growth in town light as plain words: "one and a half times", "twice", "3 times". */
export function growthWords(growth: number): string {
	if (growth < 1.75) return 'one and a half times';
	if (growth < 2.5) return 'twice';
	return `${Math.round(growth)} times`;
}
