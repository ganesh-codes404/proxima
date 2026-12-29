import type { RasterSourceSpecification } from 'maplibre-gl';
import type { BoundingBox, SkyGlow } from '../core/contracts.ts';
import type { GridLayout } from './grid.ts';

/**
 * What the pipeline writes to src/content/regions/<id>/darkness.json: the 2015 atlas read at each destination,
 * the change in satellite light since 2014, and the region's overlay. See pipeline/cosmos_pipeline/darkness.py
 */
export type RegionDarkness = {
	dataYear: number;
	naturalSky: number;
	overlay: { file: string; dataYear: number; minZoom: number; maxZoom: number; bounds: BoundingBox };
	change: { fromYear: number; toYear: number; worked: boolean; note: string };
	/** The atlas over the whole map area, for a spot the person chooses (src/lib/map/grid.ts). */
	grid?: GridLayout;
	destinations: Record<string, DarknessAt>;
};

export type DarknessAt = {
	/** Artificial brightness of the sky overhead, mcd per square metre. */
	brightness: number;
	timesNatural: number;
	band: SkyGlow['band'];
	/** Only ever widens the range of darkness downwards. It never replaces the atlas value. */
	change: { fromYear: number; toYear: number; ratio: number | null; coverage: number; verdict: 'may-have-brightened' | 'no-clear-rise' | 'unclear' } | null;
};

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
 * so it is fetched whole: that works wherever the app is served, with or without range requests.
 */
export async function overlayTiles(url: string, key: string) {
	const [{ PMTiles, Protocol }, response] = await Promise.all([import('pmtiles'), fetch(url)]);
	if (!response.ok) throw new Error(`The overlay did not load: ${response.status}`);
	const bytes = await response.arrayBuffer();
	const protocol = new Protocol();
	protocol.add(new PMTiles({ getKey: () => key, getBytes: async (offset, length) => ({ data: bytes.slice(offset, offset + length) }) }));
	return protocol.tile;
}
