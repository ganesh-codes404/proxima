import { regions } from '#content/regions.ts';
import type { GeoPoint, Origin, Region } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';
import { indiaDate, isDate } from '../core/night.ts';
import { boxContains, boxInside, INDIA_ONLY } from '../map/region.ts';

/** Starting neighbourhoods are at least this far apart (decision D4). */
export const ORIGIN_SPACING_KM = 3;
/** A town this close to a region's city uses that region's destinations, until starting neighbourhoods exist. */
export const HOME_REGION_KM = 50;

export function regionById(id: string): Region {
	const region = regions.find((region) => region.id === id);
	if (!region) throw new Error(`There is no region called ${id}`);
	return region;
}

/**
 * The region whose destinations suit this town. Null when the town is too far from every region's city for
 * travel times from there to help. Phase 2 replaces this with the nearest starting neighbourhood.
 */
export function homeRegion(at: GeoPoint, from: Region[] = regions): Region | null {
	if (!from.length) return null;
	const closest = from.reduce((a, b) => (kmBetween(b.reference, at) < kmBetween(a.reference, at) ? b : a));
	return kmBetween(closest.reference, at) < HOME_REGION_KM ? closest : null;
}

/**
 * "Use my location" picks the nearest starting neighbourhood only within this distance. Further out, trips from
 * the nearest one could be off by more than the 15-minute steps of the map. A judgement: see docs/decisions.md
 */
export const PLAN_FROM_KM = 10;

/** The starting neighbourhood nearest to a point, in any region, or null when none is within `limitKm`. */
export function nearestOrigin(at: GeoPoint, from: Region[] = regions, limitKm = PLAN_FROM_KM): { region: Region; origin: Origin } | null {
	let best: { region: Region; origin: Origin; km: number } | null = null;
	for (const region of from) {
		for (const origin of region.origins) {
			const km = kmBetween(origin.at, at);
			if (km <= limitKm && (!best || km < best.km)) best = { region, origin, km };
		}
	}
	return best && { region: best.region, origin: best.origin };
}

/** Regions with starting neighbourhoods, where the planner can plan. */
export const planningRegions = (from: Region[] = regions) => from.filter(({ origins }) => origins.length > 0);

const ID = /^[a-z0-9-]+$/;

/** Why a region may not be used. Empty means it may. */
export function regionProblems(region: Region, today: Date): string[] {
	const found: string[] = [];
	const { mapBox, reference, zones, origins, data } = region;
	if (!ID.test(region.id)) found.push('id: use only lower-case letters, digits and dashes');

	if (mapBox) {
		// A reversed box makes every other check meaningless, so it is reported alone.
		if (!(mapBox.west < mapBox.east && mapBox.south < mapBox.north)) found.push('mapBox: its edges are the wrong way round');
		else {
			if (!INDIA_ONLY.some((area) => boxInside(mapBox, area))) found.push('mapBox: reaches outside the areas known to be wholly Indian');
			if (!boxContains(mapBox, reference)) found.push('mapBox: does not contain the city');
		}
	}

	const followOn = zones.every((zone, i) => zone.fromMinutes === (i === 0 ? 0 : zones[i - 1]!.toMinutes));
	const ends = zones.every((zone, i) => {
		const last = i === zones.length - 1;
		return last ? zone.toMinutes === null : zone.toMinutes !== null && zone.toMinutes > zone.fromMinutes;
	});
	if (!zones.length || !followOn || !ends) found.push('zones: bands must start at 0 and follow on, and only the last may have no end');
	if (new Set(zones.map(({ id }) => id)).size !== zones.length) found.push('zones: a band appears twice');

	if (origins.length && !mapBox) found.push('origins: listed before the map area is worked out');
	if (new Set(origins.map(({ id }) => id)).size !== origins.length) found.push('origins: two starting points share an id');
	origins.forEach((origin, i) => {
		if (!ID.test(origin.id)) found.push(`origins: ${origin.id} needs an id of lower-case letters, digits and dashes`);
		if (!origin.name.trim()) found.push(`origins: ${origin.id} has no name`);
		if (!/^(node|way|relation)\/\d+$/.test(origin.osm)) found.push(`origins: ${origin.id} does not name its OpenStreetMap record`);
		if (!origin.group.trim()) found.push(`origins: ${origin.id} has no group`);
		if (mapBox && !boxContains(mapBox, origin.at)) found.push(`origins: ${origin.id} is off the map`);
		for (const other of origins.slice(i + 1)) {
			if (kmBetween(origin.at, other.at) < ORIGIN_SPACING_KM) found.push(`origins: ${origin.id} and ${other.id} are closer than ${ORIGIN_SPACING_KM} km`);
		}
	});

	const date = indiaDate(today);
	for (const layer of data) {
		if (!layer.source.trim() || !layer.licence.trim() || !layer.url.startsWith('https://')) {
			found.push(`data: ${layer.layer} does not say where it came from`);
		}
		if (!isDate(layer.retrieved) || layer.retrieved > date) found.push(`data: ${layer.layer} has no valid download date`);
		if (!/^sha256:[0-9a-f]{64}$/.test(layer.checksum)) found.push(`data: ${layer.layer} has no checksum`);
	}
	return found;
}
