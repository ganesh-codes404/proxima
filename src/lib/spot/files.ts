import { readGrid, type DarknessGrid, type GridLayout } from '../map/grid.ts';
import type { SpotHorizon } from './horizon.ts';
import type { PlaceEntry, PlaceIndex } from './search.ts';

// The six states' data files (src/content/states, made by pipeline/cosmos_pipeline/states.py), each fetched only
// when a spot needs it. On the web the host sees which file is asked for: one letter pair of a name, or one
// 1-degree square, never the spot itself. In the iPhone app every file is already on the phone.

const places = import.meta.glob<string>(['/src/content/states/places/*.json', '!**/index.json'], { query: '?url', import: 'default', eager: true });
const darkness = import.meta.glob<string>('/src/content/states/darkness/*.bin', { query: '?url', import: 'default', eager: true });
const restricted = import.meta.glob<string>(['/src/content/states/restricted/*.json', '!**/index.json'], { query: '?url', import: 'default', eager: true });
const terrain = import.meta.glob<string>('/src/content/states/terrain/*.bin', { query: '?url', import: 'default', eager: true });
const horizons = import.meta.glob<string>('/src/content/states/horizons/*.json', { query: '?url', import: 'default', eager: true });

export type DarknessIndex = { fromYear: number; toYear: number; tiles: Record<string, GridLayout> };
export type TerrainIndex = {
	notice: string;
	disclaimer: string;
	cells: number;
	pool: number;
	offsetArcSeconds: number;
	metresPerStep: number;
	tiles: string[];
	sea: string[];
};
export type RestrictedArea = {
	kind: string;
	name: string | null;
	osm: string;
	restricts: boolean;
	shape: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };
};
export type Outline = { states: Record<string, { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] }> };

const memo = <T>(load: () => Promise<T>) => {
	let found: Promise<T> | null = null;
	return () => (found ??= load().catch((error) => ((found = null), Promise.reject(error))));
};

async function fetched(url: string | undefined, what: string): Promise<Response | null> {
	if (!url) return null;
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${what} did not load: ${response.status}`);
	return response;
}

export const placeIndex = memo(async () => (await import('#content/states/places/index.json')).default as unknown as PlaceIndex);
export const darknessIndex = memo(async () => (await import('#content/states/darkness/index.json')).default as unknown as DarknessIndex);
export const terrainIndex = memo(async () => (await import('#content/states/terrain/index.json')).default as unknown as TerrainIndex);
export const outline = memo(async () => (await import('#content/states/outline.json')).default as unknown as Outline);

const placeFiles = new Map<string, Promise<PlaceEntry[]>>();
/** The places filed under one letter pair, [] when there is no such file. */
export function placeFile(file: string): Promise<PlaceEntry[]> {
	let found = placeFiles.get(file);
	if (!found) {
		found = fetched(places[`/src/content/states/places/${file}.json`], 'The place names').then((response) => (response ? response.json() : []));
		found.catch(() => placeFiles.delete(file));
		placeFiles.set(file, found);
	}
	return found;
}

/** The 2025 sky glow over one square, or null where the six states' data does not reach. */
export async function darknessTile(square: string): Promise<DarknessGrid | null> {
	const index = await darknessIndex();
	const layout = index.tiles[square];
	const response = await fetched(layout ? darkness[`/src/content/states/darkness/${layout.file}`] : undefined, 'The darkness map');
	return response && layout ? readGrid(layout, await response.arrayBuffer(), index) : null;
}

/** Restricted land in and just around one square. */
export async function restrictedTile(square: string): Promise<RestrictedArea[]> {
	const response = await fetched(restricted[`/src/content/states/restricted/${square}.json`], 'The restricted land');
	return response ? ((await response.json()) as { areas: RestrictedArea[] }).areas : [];
}

const heights = new Map<string, Promise<Uint8Array | null>>();
/** One square's heights, as the terrain index describes them. Null for a square of sea or beyond the data. */
export function terrainTile(square: string): Promise<Uint8Array | null> {
	let found = heights.get(square);
	if (!found) {
		found = fetched(terrain[`/src/content/states/terrain/${square}.bin`], 'The heights').then(async (response) =>
			response ? new Uint8Array(await response.arrayBuffer()) : null
		);
		found.catch(() => heights.delete(square));
		heights.set(square, found);
	}
	return found;
}

/**
 * The pipeline's exact horizons for the named high places in one square, keyed "lat,lon" as the place index gives
 * them, or null for none. Each was worked out from 30 m heights (pipeline/cosmos_pipeline/spots.py).
 * In the file: [ground metres, the 360 heights as signed bytes in quarter degrees, base64, km to the highest land, km read].
 */
export async function exactHorizons(square: string): Promise<Record<string, SpotHorizon> | null> {
	const response = await fetched(horizons[`/src/content/states/horizons/${square}.json`], 'The horizons');
	if (!response) return null;
	const file = (await response.json()) as { places: Record<string, [number, string, number, number]> };
	return Object.fromEntries(Object.entries(file.places).map(([key, packed]) => [key, unpackHorizon(packed)]));
}

export function unpackHorizon([groundM, bytes, km, lookedKm]: [number, string, number, number]): SpotHorizon {
	const raw = atob(bytes);
	const degrees = Array.from({ length: 360 }, (_, i) => ((raw.charCodeAt(i) << 24) >> 24) / 4);
	let top = 0;
	for (let d = 1; d < 360; d++) if (degrees[d]! > degrees[top]!) top = d;
	return { groundM, degrees, highest: { degrees: degrees[top]!, toward: top, km }, lookedKm, rough: false, ground: 'heights' };
}
