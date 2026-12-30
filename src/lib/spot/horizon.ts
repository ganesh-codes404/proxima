import type { GeoPoint } from '../core/contracts.ts';
import type { HorizonAt } from '../regions/horizon.ts';
import type { TerrainIndex } from './files.ts';
import { squareOf } from './where.ts';

// The land around any spot in the six states, worked out on the phone: how high it stands in each whole-degree
// direction. The same geometry as the pipeline's horizon (pipeline/cosmos_pipeline/horizon.py): eyes 1.6 m above the
// ground, the Earth's curve, light bending near the ground, and each direction the highest land within half a
// degree either side. But the heights are coarse: cells about 460 m across, each at its highest point
// (src/content/states/terrain), so this horizon is rough and errs high. It may hide a little more sky than the real one.

export const SETTING = {
	/** As [horizon] in pipeline/regions/*.toml. */
	eyeM: 1.6,
	refraction: 0.13,
	/** Cells nearer than this are left out: at that range a 460 m cell's highest point says little about the view. */
	nearM: 700,
	/** Land farther than this is left out. Beyond it, even the highest land could change the horizon by less than half a degree. */
	farKm: 200
} as const;

const EARTH_RADIUS = 6_371_000;
const METRES_PER_DEGREE = (Math.PI / 180) * EARTH_RADIUS;
const DEGREE = Math.PI / 180;

/** A horizon, as the regions' horizon files give one, and how it was found. */
export type SpotHorizon = HorizonAt & {
	/** True when worked out on the phone from coarse heights; false when the pipeline worked it out from 30 m heights. */
	rough: boolean;
	/** Where the ground height came from. */
	ground: 'map' | 'heights';
};

/** The squares within `km` of a point. */
export function squaresWithin({ lat, lon }: GeoPoint, km: number): string[] {
	const dLat = km / 111.2;
	const dLon = km / (111.2 * Math.cos(Math.min(89, Math.abs(lat) + dLat) * DEGREE));
	const found: string[] = [];
	for (let south = Math.floor(lat - dLat); south <= Math.floor(lat + dLat); south++) {
		for (let west = Math.floor(lon - dLon); west <= Math.floor(lon + dLon); west++) found.push(`${south}_${west}`);
	}
	return found;
}

/** The highest land in the cell around a point, in metres, or null where there are no heights. */
export function heightAt(index: TerrainIndex, tile: Uint8Array | null, at: GeoPoint, square = squareOf(at)): number | null {
	if (index.sea.includes(square)) return 0;
	if (!tile) return null;
	const [south, west] = square.split('_').map(Number) as [number, number];
	const step = index.pool / 3600;
	const row = Math.min(index.cells - 1, Math.max(0, Math.floor((south + 1 - at.lat) / step)));
	const column = Math.min(index.cells - 1, Math.max(0, Math.floor((at.lon - west) / step)));
	return tile[row * index.cells + column]! * index.metresPerStep;
}

/**
 * The rough horizon at a point. `groundM`, when the map gives the spot's height (a peak's), is where the eyes start;
 * otherwise the cell's own height, which on a slope may be a little high. `tiles` holds each square's heights, null
 * for sea or beyond the data. Null when the spot's own square has no heights.
 */
export function roughHorizon(at: GeoPoint, index: TerrainIndex, tiles: Map<string, Uint8Array | null>, groundM: number | null = null): SpotHorizon | null {
	const own = heightAt(index, tiles.get(squareOf(at)) ?? null, at);
	if (own === null && groundM === null) return null;
	const ground = groundM ?? own!;
	const eye = ground + SETTING.eyeM;
	const radius = EARTH_RADIUS / (1 - SETTING.refraction);
	const best = new Float64Array(360).fill(-90);
	const far = new Float64Array(360);
	const step = index.pool / 3600;
	const offset = index.offsetArcSeconds / 3600;
	const across = Math.cos(at.lat * DEGREE);
	const halfCell = (step * METRES_PER_DEGREE) / 2;
	const farM = SETTING.farKm * 1000;

	for (const square of squaresWithin(at, SETTING.farKm)) {
		const tile = tiles.get(square);
		const sea = index.sea.includes(square);
		if (!tile && !sea) continue;
		if (sea) continue; // sea is 0 m: below every horizon worth knowing, from anywhere above the shore
		const [south, west] = square.split('_').map(Number) as [number, number];
		for (let row = 0; row < index.cells; row++) {
			const lat = south + 1 - row * step - offset;
			const north = (lat - at.lat) * METRES_PER_DEGREE;
			if (Math.abs(north) > farM) continue;
			for (let column = 0; column < index.cells; column++) {
				const lon = west + column * step + offset;
				const east = (lon - at.lon) * METRES_PER_DEGREE * across;
				const metres = Math.hypot(north, east);
				if (metres < SETTING.nearM || metres > farM) continue;
				const height = tile![row * index.cells + column]! * index.metresPerStep;
				const angle = Math.atan2(height - eye - (metres * metres) / (2 * radius), metres) / DEGREE;
				const toward = (Math.atan2(east, north) / DEGREE + 360) % 360;
				const half = Math.atan2(halfCell, metres) / DEGREE + 0.5;
				for (let d = Math.ceil(toward - half); d <= Math.floor(toward + half); d++) {
					const direction = ((d % 360) + 360) % 360;
					if (angle > best[direction]!) {
						best[direction] = angle;
						far[direction] = metres;
					}
				}
			}
		}
	}
	// Directions with no land at all within reach, open sea, look down to the sea's own horizon.
	const dip = -Math.acos(radius / (radius + Math.max(0, eye))) / DEGREE;
	const degrees = Array.from(best, (value) => Math.round(Math.max(value, dip) * 10) / 10);
	let top = 0;
	for (let d = 1; d < 360; d++) if (degrees[d]! > degrees[top]!) top = d;
	return {
		groundM: Math.round(ground),
		degrees,
		highest: { degrees: degrees[top]!, toward: top, km: Math.round(far[top]! / 100) / 10 },
		lookedKm: SETTING.farKm,
		rough: true,
		ground: groundM === null ? 'heights' : 'map'
	};
}

/** How high the spot stands above the land around it, in metres: what lifts it above some of the haze. */
export function aboveGround(at: GeoPoint, index: TerrainIndex, tiles: Map<string, Uint8Array | null>, groundM: number): number {
	const heights: number[] = [];
	for (let north = -10; north <= 10; north += 1) {
		for (let east = -10; east <= 10; east += 1) {
			if (north * north + east * east > 100) continue;
			const point = { lat: at.lat + north / 111.2, lon: at.lon + east / (111.2 * Math.cos(at.lat * DEGREE)) };
			const found = heightAt(index, tiles.get(squareOf(point)) ?? null, point);
			if (found !== null) heights.push(found);
		}
	}
	if (!heights.length) return 0;
	heights.sort((a, b) => a - b);
	// The usual land within 10 km: the middle height, of cells that each hold their highest point, so a little high.
	return Math.max(0, groundM - heights[Math.floor(heights.length / 2)]!);
}
