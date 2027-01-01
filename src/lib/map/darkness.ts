import type { AddProtocolAction, RasterSourceSpecification } from 'maplibre-gl';
import type { BoundingBox, SkyGlow } from '../core/contracts.ts';
import { glowBand, NATURAL_SKY } from './glow.ts';
import type { GridLayout } from './grid.ts';
import { repaintGlow } from './repaint.ts';

/**
 * What the pipeline writes to src/content/regions/<id>/darkness.json: the 2025 sky glow read at each destination,
 * the second model's value there, how much the glow grew since 2014, and the region's overlay. The sky glow is the 2015
 * atlas raised by the growth of NASA Black Marble satellite light; the second model is Hotham's rule run on the same
 * 2025 light (pipeline/cosmos_pipeline/skyglow.py). See pipeline/cosmos_pipeline/darkness.py
 */
export type RegionDarkness = {
	/** The year the values stand for: 2025. */
	dataYear: number;
	/** The year of the atlas they were raised from: 2015. */
	atlasYear?: number;
	naturalSky: number;
	overlay: { file: string; dataYear: number; minZoom: number; maxZoom: number; bounds: BoundingBox };
	change: { fromYear: number; toYear: number; worked: boolean; note: string };
	/** The sky glow over the whole map area, for a spot the person chooses (src/lib/map/grid.ts). */
	grid?: GridLayout;
	destinations: Record<string, DarknessAt>;
};

export type DarknessAt = {
	/** Artificial brightness of the sky overhead in 2025, mcd per square metre: the 2015 atlas raised by the growth since. */
	brightness: number;
	timesNatural: number;
	band: SkyGlow['band'];
	/**
	 * The same place by a second model, mcd per square metre: Hotham's rule (2026) on NASA Black Marble 2025 light.
	 * Neither model ranks places better than the other against what people saw, so the two are the ends of a range.
	 * Absent or null where it was not worked out: the range is then the sky glow alone.
	 */
	second?: number | null;
	/** How much the satellite light reaching here grew since 2014: already counted in brightness, so only for words. */
	change: { fromYear: number; toYear: number; ratio: number | null; coverage: number; verdict: 'may-have-brightened' | 'no-clear-rise' | 'unclear' } | null;
};

/** Town light by the two models, mcd per square metre: the brighter, then the darker. One value twice without a second. */
export function townRange({ brightness, second }: Pick<DarknessAt, 'brightness' | 'second'>): [number, number] {
	const other = second ?? brightness;
	return [Math.max(brightness, other), Math.min(brightness, other)];
}

/** The atlas authors' levels at the two ends of the range, darker first: [2, 3] reads "level 2 to 3". */
export function levelRange(at: Pick<DarknessAt, 'brightness' | 'second'>): [SkyGlow['band'], SkyGlow['band']] {
	const [bright, dark] = townRange(at);
	return [glowBand(dark), glowBand(bright)];
}

/** "level 3", or "level 2 to 3". */
export const levelWords = ([from, to]: [number, number]) => (from === to ? `level ${from}` : `level ${from} to ${to}`);

/** Times the natural sky at the two ends, darker first, to three figures: "1.4 to 4.2 times". */
export function timesWords(at: Pick<DarknessAt, 'brightness' | 'second'>): string {
	const [bright, dark] = townRange(at).map((value) => Number((value / NATURAL_SKY).toPrecision(2)));
	return bright === dark ? `${dark} times` : `${dark} to ${bright} times`;
}

/** The overlay as a map source. The tiles come through the pmtiles protocol, from the file added under this key. */
export function overlaySource({ overlay }: RegionDarkness, key: string): RasterSourceSpecification {
	const { west, south, east, north } = overlay.bounds;
	return {
		type: 'raster',
		tiles: [`pmtiles://${key}/{z}/{x}/{y}`],
		tileSize: 256,
		minzoom: overlay.minZoom,
		maxzoom: overlay.maxZoom,
		bounds: [west, south, east, north]
	};
}

/**
 * Tiles for the map library's pmtiles protocol, from a region's overlay file on Cosmos itself. The file is small,
 * so it is fetched whole: that works wherever the app is served, with or without range requests. Each tile is
 * repainted in the light map's colours on its way to the map (src/lib/map/repaint.ts).
 */
export async function overlayTiles(url: string, key: string): Promise<AddProtocolAction> {
	const [{ PMTiles, Protocol }, response] = await Promise.all([import('pmtiles'), fetch(url)]);
	if (!response.ok) throw new Error(`The overlay did not load: ${response.status}`);
	const bytes = await response.arrayBuffer();
	const protocol = new Protocol();
	protocol.add(new PMTiles({ getKey: () => key, getBytes: async (offset, length) => ({ data: bytes.slice(offset, offset + length) }) }));
	return async (request, abort) => {
		const found = await protocol.tilev4(request, abort);
		return found.data instanceof Uint8Array ? { ...found, data: repaintGlow(found.data) } : (found as Awaited<ReturnType<AddProtocolAction>>);
	};
}
