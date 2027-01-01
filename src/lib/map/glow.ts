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

/**
 * How the glow is painted on the light street map: [how far along the ramp, colour, opacity]. Below about half a
 * natural sky's light it is left out, so the countryside shows as it is; then it warms from pale yellow through amber
 * to deep orange-brown, getting darker and less see-through as town light grows, so it reads in any kind of colour
 * vision. The pictures and overlays keep GLOW_RAMP in their bytes; src/lib/map/repaint.ts swaps their palettes for these.
 */
export const GLOW_ON_MAP: [along: number, colour: [number, number, number], opacity: number][] = [
	[0, [255, 241, 190], 0],
	[0.28, [255, 241, 190], 0],
	[0.42, [254, 227, 145], 0.32],
	[0.56, [254, 196, 79], 0.48],
	[0.7, [248, 153, 41], 0.58],
	[0.85, [228, 106, 22], 0.66],
	[1, [178, 66, 18], 0.74]
];

/** The colour and opacity (0 to 255) the map paints for a shade along the ramp, 0 to 1. */
export function glowPaint(along: number): [number, number, number, number] {
	const stops = GLOW_ON_MAP;
	const upper = stops.findIndex(([at]) => at >= along);
	if (upper <= 0) {
		const [, colour, opacity] = stops[upper === 0 ? 0 : stops.length - 1]!;
		return [...colour, Math.round(255 * opacity)];
	}
	const [a, from, fromOpacity] = stops[upper - 1]!;
	const [b, to, toOpacity] = stops[upper]!;
	const t = (along - a) / (b - a);
	const [r, g, bl] = from.map((c, i) => Math.round(c + (to[i]! - c) * t)) as [number, number, number];
	return [r, g, bl, Math.round(255 * (fromOpacity + (toOpacity - fromOpacity) * t))];
}

/** The key under a map: the glow's colours as they look over the map's land, from the darkest sky to the most town light. */
export function glowLegend(land: string): string {
	const stops = GLOW_ON_MAP.filter(([along], i) => i === 0 || along > 0.28).map(
		([along, colour, opacity]) => `rgb(${colour.join(' ')} / ${opacity}) ${Math.round(along * 100)}%`
	);
	return `linear-gradient(90deg, ${stops.join(', ')}), ${land}`;
}
