import type { GeoPoint } from '../core/contracts.ts';
import type { Outline, RestrictedArea } from './files.ts';

// Where a spot is: which of the six states, and what restricted land the map marks at it or near it. Plain
// geometry on the phone, from the pipeline's outline and restricted-land files.

type Shape = { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] };

const KM_PER_DEGREE = 111.2;

/** The 1-degree square a point is in, by its south-west corner, as the pipeline names files. */
export const squareOf = ({ lat, lon }: GeoPoint) => `${Math.floor(lat)}_${Math.floor(lon)}`;
/** Restricted land farther than this is not mentioned. */
export const CAUTION_KM = 3;
/** Closer than this to restricted land counts as inside it. */
export const EDGE_KM = 0.1;

const polygonsOf = (shape: Shape): number[][][][] => (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates);

/** Whether a point is inside a ring, by counting the edges a line due east crosses. */
function inRing(ring: number[][], lon: number, lat: number): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i]!;
		const [xj, yj] = ring[j]!;
		if (yi! > lat !== yj! > lat && lon < ((xj! - xi!) * (lat - yi!)) / (yj! - yi!) + xi!) inside = !inside;
	}
	return inside;
}

export function covers(shape: Shape, { lat, lon }: GeoPoint): boolean {
	return polygonsOf(shape).some(([outer, ...holes]) => !!outer && inRing(outer, lon, lat) && !holes.some((hole) => inRing(hole, lon, lat)));
}

/** Kilometres from a point to the nearest edge of a shape. Flat-earth arithmetic: close enough within a few km. */
export function kmToEdge(shape: Shape, { lat, lon }: GeoPoint): number {
	const across = Math.cos((lat * Math.PI) / 180);
	let best = Infinity;
	for (const polygon of polygonsOf(shape)) {
		for (const ring of polygon) {
			for (let i = 1; i < ring.length; i++) {
				const ax = (ring[i - 1]![0]! - lon) * across;
				const ay = ring[i - 1]![1]! - lat;
				const bx = (ring[i]![0]! - lon) * across;
				const by = ring[i]![1]! - lat;
				const dx = bx - ax;
				const dy = by - ay;
				const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
				best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
			}
		}
	}
	return best * KM_PER_DEGREE;
}

/** How far outside a state's simplified border a point may be and still count as in it: the coast, mostly. */
const BORDER_KM = 3;

/** The state a point is in, or null outside the six. The borders are simplified to about 1 km, so a point just outside counts. */
export function stateAt(outline: Outline, at: GeoPoint): string | null {
	const states = Object.entries(outline.states);
	const inside = states.find(([, shape]) => covers(shape, at));
	if (inside) return inside[0];
	const [name, km] = states.map(([state, shape]) => [state, kmToEdge(shape, at)] as const).reduce((a, b) => (b[1] < a[1] ? b : a));
	return km <= BORDER_KM ? name : null;
}

export type Caution = { kind: string; name: string | null; km: number; inside: boolean };

/** Restricted land at the spot or within CAUTION_KM of it, nearest first, each named once. */
export function cautionsAt(areas: RestrictedArea[], at: GeoPoint): Caution[] {
	const found: Caution[] = [];
	for (const area of areas) {
		if (!area.restricts) continue;
		// On the edge counts as in: the map draws edges to about 50 m (the same rule as the pipeline's best spots).
		const edge = covers(area.shape, at) ? 0 : kmToEdge(area.shape, at);
		const inside = edge <= EDGE_KM;
		const km = inside ? 0 : edge;
		if (inside || km <= CAUTION_KM) found.push({ kind: area.kind, name: area.name, km, inside });
	}
	const seen = new Set<string>();
	return found
		.toSorted((a, b) => a.km - b.km)
		.filter(({ kind, name }) => {
			const key = `${kind}|${name ?? ''}`;
			return !seen.has(key) && (seen.add(key), true);
		});
}

/** A caution in plain words. Inside restricted land, the words say so first. */
export function cautionText({ kind, name, km, inside }: Caution): string {
	const what = /^[aeiou]/.test(kind) ? `an ${kind}` : kind.endsWith(' land') ? kind : `a ${kind}`;
	const named = name ? `${name}, ${what}` : what;
	if (inside && kind === 'military land') return `The map puts this spot inside military land${name ? `, ${name}` : ''}. Never go onto it.`;
	if (inside) return `The map puts this spot inside ${named}. Do not go in at night without the permit or booked stay its managers require.`;
	const distance = km < 1 ? 'less than 1 km' : `about ${Math.round(km)} km`;
	if (kind === 'military land') return `The map marks military land${name ? `, ${name},` : ''} ${distance} away. Never go onto it.`;
	return `The map marks ${named} ${distance} away. Do not go into it at night without the permit or booked stay its managers require.`;
}
