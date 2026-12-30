import type { GeoPoint } from '../core/contracts.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { darknessAtPoint } from '../map/grid.ts';
import { darknessTile, exactHorizons, outline, restrictedTile, terrainIndex, terrainTile } from './files.ts';
import { aboveGround, roughHorizon, SETTING, squaresWithin, type SpotHorizon } from './horizon.ts';
import { cautionsAt, squareOf, stateAt, type Caution } from './where.ts';

// Everything Cosmos knows about one spot, loaded from the six states' files. Nothing here is sent anywhere: the
// files are fetched by square, and the spot itself stays on the phone.

/** A spot someone chose: a place found by name, or coordinates. */
export type Spot = {
	name: string;
	alsoCalled: string | null;
	/** The map's kind, "peak" or "village", or null for coordinates. */
	kind: string | null;
	at: GeoPoint;
	/** The map's height for a peak, metres. */
	heightM: number | null;
	district: string | null;
	state: string | null;
};

export type SpotWorld = {
	/** Which of the six states it is in, or null outside them. */
	state: string | null;
	darkness: DarknessAt | null;
	horizon: SpotHorizon | null;
	aboveGround: number;
	cautions: Caution[];
	/** Copernicus's notice and disclaimer, shown wherever the horizon is. */
	heights: { notice: string; disclaimer: string };
};

/** Kinds whose exact horizon the pipeline works out, from the highest ground near the map's point for a peak or hill. */
export const HIGH_PLACES = new Set(['peak', 'hill', 'viewpoint', 'fort', 'camp site']);

export async function loadSpot(spot: Spot): Promise<SpotWorld> {
	const { at } = spot;
	const square = squareOf(at);
	const [shapes, grid, areas, index, exact] = await Promise.all([
		outline(),
		darknessTile(square),
		restrictedTile(square),
		terrainIndex(),
		spot.kind && HIGH_PLACES.has(spot.kind) ? exactHorizons(square) : Promise.resolve(null)
	]);
	const squares = squaresWithin(at, SETTING.farKm);
	const tiles = new Map(await Promise.all(squares.map(async (s) => [s, await terrainTile(s)] as const)));
	const found = exact?.[`${at.lat.toFixed(4)},${at.lon.toFixed(4)}`] ?? null;
	const horizon = found ?? roughHorizon(at, index, tiles, spot.heightM);
	return {
		state: stateAt(shapes, at),
		darkness: grid ? darknessAtPoint(grid, at) : null,
		horizon,
		aboveGround: horizon ? aboveGround(at, index, tiles, horizon.groundM) : 0,
		cautions: cautionsAt(areas, at),
		heights: { notice: index.notice, disclaimer: index.disclaimer }
	};
}
