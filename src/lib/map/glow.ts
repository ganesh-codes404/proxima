import type { SkyGlow } from '../core/contracts.ts';

// Light from towns in the night sky: the 2025 sky glow, the 2015 world atlas raised by the growth of NASA's satellite
// light since 2014 (pipeline/cosmos_pipeline/skyglow.py). Values compare it with a natural sky: 1 means town light
// doubles the darkness's own faint glow.

/** The year the sky glow stands for. */
export const GLOW_YEAR = 2025;
/** The year of the atlas it was raised from, and of the satellite light that atlas was made from. */
export const ATLAS_YEAR = 2015;
export const ATLAS_DATA_YEAR = 2014;
export const NATURAL_SKY = 0.174; // mcd per square metre, the atlas's own figure

/**
 * The atlas authors' levels, in mcd per square metre. At the third, the Milky Way is lost. At the fourth,
 * eyes never fully adapt to the dark. Falchi and others 2016, figure 10.
 */
export const BAND_ENDS = [0.014, 0.087, 0.688, 3];

export const glowBand = (brightness: number) =>
	(1 + BAND_ENDS.filter((end) => brightness > end).length) as SkyGlow['band'];

/** The colours of the glow on the map. One hue that only gets lighter, so it reads the same in any kind of colour vision. */
export const GLOW_RAMP = { faintest: 0.1, brightest: 40, from: [38, 66, 138], to: [238, 236, 255] };

/** How far along the ramp, 0 to 1, for light that is this many times a natural sky. */
export const glowShade = (times: number) => {
	const { faintest, brightest } = GLOW_RAMP;
	if (!(times > 0)) return 0;
	return Math.min(1, Math.max(0, Math.log(times / faintest) / Math.log(brightest / faintest)));
};
