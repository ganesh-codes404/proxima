import starCounts from '#content/star-counts.json' with { type: 'json' };
import type { BodyPosition } from '../core/contracts.ts';
import { townRange, type DarknessAt } from '../map/darkness.ts';
import { glowBand } from '../map/glow.ts';
import type { Air } from './haze.ts';
import { PLAN_RULES } from './rules.ts';

// How dark the sky is at a place and moment, from published models (docs/PLANNING_ENGINE.md, section 4):
// town light by two models, the 2025 sky glow (the 2015 atlas raised by the growth of satellite light since 2014) and
// Hotham's rule on 2025 satellite light, which give the two ends of the range; the natural sky, and moonlight from Krisciunas and Schaefer (1991, PASP 103, 1033). Then the faintest star a person
// can see, from Crumey (2014, MNRAS 442, 2600), and how many stars that leaves, from the d3-celestial catalogue.
// The sky is judged overhead, where the atlas measures town light.
// For a night, haze then dims the stars themselves (docs/reports/darkness-haze.md): forecast, or typical for the
// month. A place's own darkness, "on a moonless night", stays without haze, so its words describe the place.

const RAD = Math.PI / 180;
const { darkness: RULES } = PLAN_RULES;

/** One nanolambert, the unit Krisciunas and Schaefer use, in mcd per square metre. */
export const NANOLAMBERT = 1e-2 / Math.PI;

/** How many thicknesses of air light passes through from this far below the zenith. Krisciunas and Schaefer, equation 3. */
export const airmass = (zenithDegrees: number) => 1 / Math.sqrt(1 - 0.96 * Math.sin(zenithDegrees * RAD) ** 2);

/**
 * Moonlight scattered into one part of the sky, in nanolamberts. Krisciunas and Schaefer, equations 15 and 19 to 21.
 * `phaseAngle` is 0 at full Moon and 180 at new. `separation` is the angle from the Moon to the part of the sky.
 */
export function moonlight({
	phaseAngle,
	separation,
	moonZenith,
	skyZenith,
	extinction
}: {
	phaseAngle: number;
	separation: number;
	moonZenith: number;
	skyZenith: number;
	extinction: number;
}): number {
	const a = Math.abs(phaseAngle);
	const moon = 10 ** (-0.4 * (3.84 + 0.026 * a + 4e-9 * a ** 4));
	const rayleigh = 10 ** 5.36 * (1.06 + Math.cos(separation * RAD) ** 2);
	// Scattering by larger particles. Close to the Moon this forms the aureole, with its own formula.
	const mie = separation >= 10 ? 10 ** (6.15 - separation / 40) : 6.2e7 * separation ** -2;
	return (rayleigh + mie) * moon * 10 ** (-0.4 * extinction * airmass(moonZenith)) * (1 - 10 ** (-0.4 * extinction * airmass(skyZenith)));
}

/**
 * The faintest star a person can see against a sky of this brightness, in cd per square metre.
 * Crumey 2014, equation 53, from Blackwell's measurements: the threshold in lux, then as a magnitude.
 * Only valid up to about 3 × 10⁻³ cd/m², so callers stop at `brightestModelled`.
 */
export function faintestStar(skyCdPerM2: number, fieldFactor: number): number {
	const threshold = fieldFactor * (6.505e-4 * skyCdPerM2 ** 0.25 - 8.461e-4 * skyCdPerM2 ** 0.5) ** 2;
	return -2.5 * Math.log10(threshold / 2.54e-6);
}

/** Stars in the whole sky at least this bright, read between the table's tenths of a magnitude. */
export function starsBrighterThan(magnitude: number): number {
	const { from, step, counts } = starCounts;
	const at = Math.min(counts.length - 1, Math.max(0, (magnitude - from) / step));
	const i = Math.min(counts.length - 2, Math.floor(at));
	const [a, b] = [counts[i]!, counts[i + 1]!];
	const f = at - i;
	// Star counts grow roughly as a power of ten, so read between steps on a log scale.
	return a > 0 ? a * (b / a) ** f : a + (b - a) * f;
}

/** Atlas units, mcd per square metre, as magnitudes per square arcsecond. */
export const skyMagnitude = (mcd: number) => RULES.naturalSkyMagnitude - 2.5 * Math.log10(mcd / RULES.naturalSky);
/** The brightest sky Crumey's approximation covers, mcd per square metre. */
export const BRIGHTEST = RULES.naturalSky * 10 ** (0.4 * (RULES.naturalSkyMagnitude - RULES.brightestModelled));

const naturalFaintest = faintestStar(RULES.naturalSky * 1e-3, RULES.fieldFactor);
const naturalStars = starsBrighterThan(naturalFaintest);

/** How much the air dims a star overhead, in magnitudes: the air itself, ozone, and haze, less on a hilltop. */
export function extinctionOf({ haze, aboveGround = 0 }: Pick<Air, 'haze' | 'aboveGround'>): number {
	return RULES.cleanAirExtinction + RULES.hazeExtinction * Math.max(0, haze) * Math.exp(-Math.max(0, aboveGround) / RULES.hazeHeight);
}
/** The stars "a truly dark sky" shows: a natural sky in clean air. */
const referenceStars = starsBrighterThan(naturalFaintest - extinctionOf({ haze: RULES.referenceHaze }));

/** The extra magnitudes nearby lights cost in town, by the atlas level of the town light. */
export const townPenalty = (town: number) => RULES.townPenalty[glowBand(town) - 1]!;

/**
 * The share of a natural, moonless sky's stars that a sky of this brightness shows. Null beyond the model.
 * With `dimming`, the stars are also dimmed by that many magnitudes, against a natural sky in clean air, and the
 * share never passes 1.
 */
export function starShare(mcd: number, dimming?: number): number | null {
	if (mcd > BRIGHTEST) return null;
	const faintest = faintestStar(Math.max(mcd, RULES.naturalSky) * 1e-3, RULES.fieldFactor);
	if (dimming === undefined) return starsBrighterThan(faintest) / naturalStars;
	return Math.min(1, starsBrighterThan(faintest - dimming) / referenceStars);
}

/** Moonlight overhead, in mcd per square metre. Zero while the Moon is down. `extinction` is the night's own k. */
export function moonlightOverhead({ altitude, lit }: Pick<BodyPosition, 'altitude' | 'lit'>, extinction: number = RULES.extinction): number {
	if (altitude <= 0) return 0;
	const moonZenith = 90 - altitude;
	const phaseAngle = Math.acos(Math.min(1, Math.max(-1, 2 * lit - 1))) / RAD;
	return (
		moonlight({ phaseAngle, separation: Math.max(moonZenith, RULES.closestToMoon), moonZenith, skyZenith: 0, extinction }) *
		NANOLAMBERT
	);
}

export type Range = { low: number; high: number };
export type DarknessMoment = {
	/** With the Moon and its error, between the two models of town light. */
	withMoon: Range;
	/** Town light alone, for the words, which describe the place rather than the night. */
	moonless: Range;
	/** The middle estimate, town light halfway between the models on a log scale, for "Moonlight may interfere". */
	middle: { withMoon: number; moonless: number };
	/** The sky's brightness at the middle estimate, mcd per square metre, for "Details". */
	sky: number;
	/** The night's air, and the magnitudes it took from every star, or null when no haze was given. */
	air: (Air & { dimming: number }) | null;
};

/**
 * How dark the sky overhead is at one moment. `moon` is null when moonlight is not held against a place. `air` is
 * the night's haze; with it the stars of `withMoon` are dimmed by the haze, and by nearby lights where people start.
 */
export function darknessMoment(atlas: DarknessAt | null, moon: Pick<BodyPosition, 'altitude' | 'lit'> | null, air: Air | null = null): DarknessMoment {
	const natural = RULES.naturalSky;
	// Two models of town light, neither better than the other against what people saw: the brighter gives the low
	// end of the range, the darker the high end. The growth since 2014 is already in both: atlas.change is for words.
	const [lowTown, highTown] = atlas ? townRange({ brightness: Math.max(0, atlas.brightness), second: atlas.second == null ? null : Math.max(0, atlas.second) }) : [null, null];
	const town = lowTown === null || highTown === null ? null : Math.sqrt(lowTown * highTown);
	const k = air ? extinctionOf(air) : RULES.extinction;
	const dimming = air ? k + (air.start && town !== null ? townPenalty(town) : 0) : undefined;
	const light = moon ? moonlightOverhead(moon, k) : 0;
	const phaseAngle = moon ? Math.acos(Math.min(1, Math.max(-1, 2 * moon.lit - 1))) / RAD : 180;
	const opposition = phaseAngle < RULES.oppositionWithin ? RULES.oppositionUpTo : 1;

	const range = (lowSky: number | null, highSky: number, dim?: number): Range => ({
		low: lowSky === null ? 0 : (starShare(lowSky, dim) ?? 0),
		high: starShare(highSky, dim) ?? starShare(BRIGHTEST, dim)!
	});
	const middleSky = natural + (town ?? 0) + light;
	return {
		withMoon: range(
			lowTown === null ? null : natural + lowTown + light * (1 + RULES.moonlightError) * opposition,
			natural + (highTown ?? 0) + light * (1 - RULES.moonlightError),
			dimming
		),
		moonless: range(lowTown === null ? null : natural + lowTown, natural + (highTown ?? 0)),
		middle: { withMoon: starShare(middleSky, dimming) ?? 0, moonless: starShare(natural + (town ?? 0)) ?? 0 },
		sky: middleSky,
		air: air && dimming !== undefined ? { ...air, dimming } : null
	};
}

export type DarknessLevel = 'excellent' | 'good' | 'some-glow' | 'bright';
/** The words for a place's darkness, from the low end of its moonless range. */
export function darknessLevel(moonlessLow: number): DarknessLevel {
	if (moonlessLow >= RULES.excellent) return 'excellent';
	if (moonlessLow >= RULES.good) return 'good';
	return moonlessLow >= RULES.someGlow ? 'some-glow' : 'bright';
}
