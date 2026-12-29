import type { GeoPoint, Mode } from '../core/contracts.ts';
import type { Trip } from '../planner/types.ts';

/**
 * What the pipeline writes to src/content/regions/<id>/travel/<group>.json, one file for the starting points in
 * each 10 km square. See pipeline/cosmos_pipeline/travel.py
 */
export type TravelFile = {
	group: string;
	/** The steps of the reachable areas, in minutes on clear roads. */
	minutes: number[];
	/** reach[originId][mode]: one area for each step in `minutes`. */
	reach: Record<string, Partial<Record<Mode, Area[]>>>;
	/**
	 * destinations[originId][destinationId][mode]: the trip to each published destination. Empty until the first
	 * place is published (docs/ROADMAP.md, Phase 9). A missing trip means no route was found.
	 */
	destinations: Record<string, Record<string, Partial<Record<Mode, TripRecord>>>>;
	/**
	 * areas[originId][mode]: the darkest areas trips reach (Phase 11), each with the longest trips, in minutes, that
	 * it is the darkest for. Missing until the pipeline's areas step runs. See pipeline/cosmos_pipeline/areas.py
	 */
	areas?: Record<string, Partial<Record<Mode, AreaTrip[]>>>;
	layers: Record<string, string>;
};

/** A list of pieces. Each piece is a list of rings, the outline first and then any holes. */
export type Area = string[][];

/** A trip as the file holds it: the planner's Trip, and the route as an encoded line with precision 5, latitude first. */
export type TripRecord = Trip & { km: number; cityKm: number; route?: string };

/** The trip to a dark area, and the longest trips it is the darkest for: one of [45, 90, 180] or more. */
export type AreaTrip = TripRecord & { area: string; within: number[] };

/** Rings of the reachable areas are encoded with precision 3, 0.001 degrees, as the file's `encoding` says. */
export const AREA_PRECISION = 3;
export const ROUTE_PRECISION = 5;

/** The encoded polyline format (Google's), latitude first. */
export function decodeLine(text: string, precision: number): GeoPoint[] {
	const factor = 10 ** precision;
	const points: GeoPoint[] = [];
	let lat = 0;
	let lon = 0;
	let i = 0;
	const next = () => {
		let result = 0;
		let shift = 0;
		let byte: number;
		do {
			if (i >= text.length) throw new Error('An encoded line ends in the middle of a number');
			byte = text.charCodeAt(i++) - 63;
			result |= (byte & 0x1f) << shift;
			shift += 5;
		} while (byte >= 0x20);
		return result & 1 ? ~(result >> 1) : result >> 1;
	};
	while (i < text.length) {
		lat += next();
		lon += next();
		points.push({ lat: lat / factor, lon: lon / factor });
	}
	return points;
}

/** The reverse of decodeLine, for tests and invented previews. */
export function encodeLine(points: GeoPoint[], precision: number): string {
	const factor = 10 ** precision;
	let text = '';
	let last = { lat: 0, lon: 0 };
	const put = (value: number) => {
		let rest = value < 0 ? ~(value << 1) : value << 1;
		while (rest >= 0x20) {
			text += String.fromCharCode((0x20 | (rest & 0x1f)) + 63);
			rest >>= 5;
		}
		text += String.fromCharCode(rest + 63);
	};
	for (const point of points) {
		const next = { lat: Math.round(point.lat * factor), lon: Math.round(point.lon * factor) };
		put(next.lat - last.lat);
		put(next.lon - last.lon);
		last = next;
	}
	return text;
}

export type ZoneLine = { minutes: number; label: string };
export type Position = [number, number];
export type ZoneFeature = {
	type: 'Feature';
	properties: ZoneLine;
	geometry: { type: 'MultiPolygon'; coordinates: Position[][][] };
};
export type Zones = { type: 'FeatureCollection'; features: ZoneFeature[] };

/**
 * Fewer points along a line, none further than `tolerance` degrees from the original (Douglas and Peucker 1973).
 * Only for drawing: the outlines follow every road's reach, which at a whole region's scale is noise.
 */
export function simplify(points: Position[], tolerance: number): Position[] {
	if (tolerance <= 0 || points.length < 3) return points;
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length) {
		const [first, last] = stack.pop()!;
		const [ax, ay] = points[first]!;
		const [bx, by] = points[last]!;
		const [dx, dy] = [bx - ax, by - ay];
		const length = Math.hypot(dx, dy);
		let far = -1;
		let farthest = tolerance;
		for (let i = first + 1; i < last; i++) {
			const [px, py] = points[i]!;
			const distance = length === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
			if (distance > farthest) [far, farthest] = [i, distance];
		}
		if (far >= 0) {
			keep[far] = 1;
			stack.push([first, far], [far, last]);
		}
	}
	return points.filter((_, i) => keep[i]);
}

const closed = (ring: Position[]): Position[] => {
	const [first, last] = [ring[0], ring.at(-1)];
	return first && last && (first[0] !== last[0] || first[1] !== last[1]) ? [...ring, first] : ring;
};

/**
 * The areas reachable from a starting point within each of these times, as map shapes. A time that is not one
 * of the file's steps is left out, as is a starting point or way of travelling the file does not cover.
 */
export function reachAreas(file: TravelFile, originId: string, mode: Mode, times: ZoneLine[], tolerance = 0): Zones {
	const areas = file.reach[originId]?.[mode];
	const features: ZoneFeature[] = [];
	for (const line of times) {
		const area = areas?.[file.minutes.indexOf(line.minutes)];
		if (!area) continue;
		const coordinates = area
			.map((piece) =>
				piece
					.map((ring) => closed(simplify(closed(decodeLine(ring, AREA_PRECISION).map(({ lat, lon }): Position => [lon, lat])), tolerance)))
					.filter((ring, i) => i === 0 || ring.length >= 4) // a hole simplified away is dropped
			)
			.filter(([outline]) => outline!.length >= 4);
		features.push({ type: 'Feature', properties: line, geometry: { type: 'MultiPolygon', coordinates } });
	}
	return { type: 'FeatureCollection', features };
}

/** The planner's trips from one starting point, without the routes. */
export function tripsFrom(file: TravelFile, originId: string): Record<string, Partial<Record<Mode, Trip>>> {
	const trips: Record<string, Partial<Record<Mode, Trip>>> = {};
	for (const [destinationId, byMode] of Object.entries(file.destinations[originId] ?? {})) {
		trips[destinationId] = {};
		for (const [mode, record] of Object.entries(byMode) as [Mode, TripRecord][]) {
			const { route: _, ...trip } = record;
			trips[destinationId][mode] = trip;
		}
	}
	return trips;
}

/** The route to draw to a destination or a dark area, or null when the file has none. */
export function routeOf(file: TravelFile, originId: string, id: string, mode: Mode): GeoPoint[] | null {
	const route = file.destinations[originId]?.[id]?.[mode]?.route ?? areaTripsFrom(file, originId, mode).find(({ area }) => area === id)?.route;
	return route ? decodeLine(route, ROUTE_PRECISION) : null;
}

/** The darkest areas from one starting point, nearest choice first. Empty when the file has none. */
export const areaTripsFrom = (file: TravelFile, originId: string, mode: Mode): AreaTrip[] => file.areas?.[originId]?.[mode] ?? [];

/** Inside a ring of [lon, lat] points, by counting crossings to the east. */
function inRing(ring: GeoPoint[], { lat, lon }: GeoPoint): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const a = ring[i]!;
		const b = ring[j]!;
		if (a.lat > lat !== b.lat > lat && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
	}
	return inside;
}

/** Inside one of the area's pieces, and not in a hole of it. */
export function inArea(area: Area, at: GeoPoint): boolean {
	return area.some(([outline, ...holes]) => {
		if (!outline || !inRing(decodeLine(outline, AREA_PRECISION), at)) return false;
		return !holes.some((hole) => inRing(decodeLine(hole, AREA_PRECISION), at));
	});
}

/**
 * How long a trip to any point takes, read from the reachable areas: more than `fewest` minutes and at most `most`.
 * Null when the point is beyond the last step, or no road reaches it. Only as good as the steps, 15 minutes apart.
 */
export function spotMinutes(file: TravelFile, originId: string, mode: Mode, at: GeoPoint): { fewest: number; most: number } | null {
	const areas = file.reach[originId]?.[mode];
	if (!areas) return null;
	const step = file.minutes.findIndex((_, i) => areas[i] && inArea(areas[i]!, at));
	return step < 0 ? null : { fewest: step === 0 ? 0 : file.minutes[step - 1]!, most: file.minutes[step]! };
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Why a travel file may not be used. Empty means it may. */
export function travelProblems(file: TravelFile, originIds: string[]): string[] {
	const found: string[] = [];
	const steps = file.minutes;
	if (!steps.length || steps.some((m, i) => !(Number.isInteger(m) && m > 0 && (i === 0 || m > steps[i - 1]!)))) found.push('minutes: steps must rise');
	for (const id of originIds) {
		if (!file.reach[id]) found.push(`reach: ${id} is missing`);
		for (const [mode, areas] of Object.entries(file.reach[id] ?? {})) {
			if (areas.length !== steps.length) found.push(`reach: ${id} ${mode} needs one area for each step`);
		}
	}
	for (const [originId, byMode] of Object.entries(file.areas ?? {})) {
		if (!originIds.includes(originId)) found.push(`areas: ${originId} is not a starting point of this group`);
		for (const [mode, trips] of Object.entries(byMode)) {
			for (const { area, within, minutes, km, cityKm, warnings, closures } of trips) {
				const where = `areas: ${originId} to ${area} by ${mode}`;
				if (!(minutes > 0 && km > 0 && cityKm >= 0 && cityKm <= km)) found.push(`${where} needs minutes, km and city km`);
				if (!within.length || within.some((limit) => !(minutes <= limit))) found.push(`${where} takes longer than a trip it is the darkest for`);
				if (!Array.isArray(warnings) || !Array.isArray(closures)) found.push(`${where} needs warnings and closures`);
			}
		}
	}
	for (const [originId, trips] of Object.entries(file.destinations)) {
		if (!originIds.includes(originId)) found.push(`destinations: ${originId} is not a starting point of this group`);
		for (const [destinationId, byMode] of Object.entries(trips)) {
			for (const [mode, trip] of Object.entries(byMode)) {
				const where = `destinations: ${originId} to ${destinationId} by ${mode}`;
				const { minutes, km, cityKm, warnings, closures } = trip;
				if (!(minutes > 0 && km > 0 && cityKm >= 0 && cityKm <= km)) found.push(`${where} needs minutes, km and city km`);
				if (!Array.isArray(warnings) || warnings.some((warning) => typeof warning !== 'string' || !warning.trim())) found.push(`${where} has a blank warning`);
				if (!Array.isArray(closures) || closures.some(({ road, from, until }) => !road || !CLOCK.test(from) || !CLOCK.test(until))) {
					found.push(`${where} has a closure without a road or times`);
				}
			}
		}
	}
	return found;
}
