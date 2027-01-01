import type { GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { BoundingBox, GeoPoint } from '../core/contracts.ts';
import type { Position, Zones } from '../regions/travel.ts';

// The Plan map's own layers, drawn over the roads and the darkness overlay: lines around the areas reachable in
// each band of time, dashed squares around the darkest areas (Phase 11), and the chosen route. All come from
// Cosmos's files, never from the map service, so they cannot add a border or a name (tests/map.test.ts).

export const PLAN_SOURCES = ['zones', 'zone-labels', 'areas', 'route'] as const;

/** Dark lines with a white edge, to read over the light street map and the glow alike. */
const LINE = '#202124';
const CASING = '#ffffff';
/** The chosen route: a blue line with a white edge, as street maps draw directions. */
const ROUTE = '#2a56b0';

type Data = Exclude<Parameters<GeoJSONSource['setData']>[0], string>;

export const zonesSource = (zones: Zones): GeoJSONSourceSpecification => ({ type: 'geojson', data: zones });

/**
 * Where each line's label goes: the northernmost point of the area that is on screen (`shows` says which points
 * are). The outlines reach out along roads, too jagged for a label to follow them, so each label sits at the top
 * of its own area. A line with no point on screen gets no label.
 */
export function zoneLabels({ features }: Zones, shows: (point: Position) => boolean = () => true): Data {
	return {
		type: 'FeatureCollection',
		features: features.flatMap(({ properties, geometry }) => {
			const points = geometry.coordinates.flatMap(([outline]) => outline ?? []).filter(shows);
			if (!points.length) return [];
			const top = points.reduce((a, b) => (b[1] > a[1] ? b : a));
			return [{ type: 'Feature' as const, properties: { label: properties.label }, geometry: { type: 'Point' as const, coordinates: top } }];
		})
	};
}

export const zoneLabelsSource = (zones: Zones): GeoJSONSourceSpecification => ({ type: 'geojson', data: zoneLabels(zones) });

export const routeData = (route: GeoPoint[] | null): Data => ({
	type: 'FeatureCollection',
	features: route ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.map(({ lat, lon }) => [lon, lat]) } }] : []
});

export const routeSource = (route: GeoPoint[] | null): GeoJSONSourceSpecification => ({ type: 'geojson', data: routeData(route) });

/** A dark area as the map draws it: its square, and the letter it has in the list. */
export type AreaBox = { id: string; label: string; box: BoundingBox };

export const areasData = (areas: AreaBox[]): Data => ({
	type: 'FeatureCollection',
	features: areas.map(({ id, label, box: { west, south, east, north } }) => ({
		type: 'Feature',
		properties: { id, label },
		geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] }
	}))
});

export const areasSource = (areas: AreaBox[]): GeoJSONSourceSpecification => ({ type: 'geojson', data: areasData(areas) });

/** Shorter trips get brighter, thicker lines, so the lines can be told apart without colour. */
const lines: [minutes: number, width: number, opacity: number][] = [
	[45, 2.2, 0.95],
	[90, 1.6, 0.75],
	[180, 1.2, 0.55]
];

export function planLayers(): LayerSpecification[] {
	const zoneLines = lines.map(
		([minutes, width, opacity], i): LayerSpecification => ({
			id: `zone-${minutes}`,
			type: 'line',
			source: 'zones',
			filter: i === lines.length - 1 ? ['>=', ['get', 'minutes'], minutes] : ['==', ['get', 'minutes'], minutes],
			layout: { 'line-join': 'round' },
			paint: { 'line-color': LINE, 'line-opacity': opacity, 'line-width': width }
		})
	);
	return [
		...zoneLines,
		{
			id: 'zone-labels',
			type: 'symbol',
			source: 'zone-labels',
			layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-anchor': 'bottom', 'text-offset': [0, -0.3], 'text-allow-overlap': true },
			paint: { 'text-color': LINE, 'text-halo-color': CASING, 'text-halo-width': 1.8 }
		},
		{
			// Dashed, because nothing inside has been checked: an area, never a place.
			id: 'area-squares',
			type: 'line',
			source: 'areas',
			layout: { 'line-join': 'round' },
			paint: { 'line-color': LINE, 'line-opacity': 0.9, 'line-width': 1.6, 'line-dasharray': [2, 1.5] }
		},
		{
			id: 'route-casing',
			type: 'line',
			source: 'route',
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: { 'line-color': CASING, 'line-width': 8 }
		},
		{
			id: 'route',
			type: 'line',
			source: 'route',
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: { 'line-color': ROUTE, 'line-width': 5 }
		}
	];
}
