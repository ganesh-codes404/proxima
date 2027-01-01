import type { ExpressionSpecification, ImageSourceSpecification, LayerSpecification, RasterSourceSpecification, StyleSpecification } from 'maplibre-gl';
import type { BoundingBox, MapProvider } from '../core/contracts.ts';

/** The glow under the map: one picture pinned to a box (the Places map), or a region's tiled overlay (src/lib/map/darkness.ts). */
export type GlowSource = ImageSourceSpecification | RasterSourceSpecification;

export const glowPicture = (url: string, { west, south, east, north }: BoundingBox): ImageSourceSpecification => ({
	type: 'image',
	url,
	coordinates: [[west, north], [east, north], [east, south], [west, south]]
});

const english: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];

/**
 * The map's colours: a light street map in the familiar colours of everyday map apps, the same in the light and the
 * dark look. Land a cool pale grey, towns a shade darker, woods and protected land green, water a clear blue, main
 * highways yellow, other roads white with a grey edge, and names in dark grey on a white halo.
 */
export const MAP = {
	land: '#f1f3f4',
	town: '#e8eaed',
	wood: '#d4ead0',
	park: '#c6e6c1',
	water: '#aadaff',
	waterName: '#4a7fb5',
	highway: '#fde293',
	highwayEdge: '#eab94e',
	road: '#ffffff',
	roadEdge: '#d5d8dc',
	name: '#3c4043',
	nameStrong: '#202124',
	nameQuiet: '#5f6368',
	halo: '#ffffff'
} as const;

/** The glow of town light. Its pictures come already repainted in the light map's colours (src/lib/map/repaint.ts). */
const glowPaint = { 'raster-opacity': 1, 'raster-fade-duration': 0 } as const;

const lines = ['==', ['geometry-type'], 'LineString'] as ExpressionSpecification;

/**
 * Cosmos draws its own few layers instead of borrowing a ready-made style. The map data holds borders that
 * India disputes, and a layer that is not listed here can never appear. tests/map.test.ts guards this.
 */
export function mapStyle({ tilesUrl, lettersUrl }: MapProvider, glow: GlowSource): StyleSpecification {
	/** A road's width at zoom 6 and at zoom 14, eased between. */
	const width = (at6: number, at14: number): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], 6, at6, 14, at14];
	const roads = (id: string, classes: string[], color: string, line: ExpressionSpecification, minzoom: number): LayerSpecification => ({
		id,
		type: 'line',
		source: 'map',
		'source-layer': 'transportation',
		minzoom,
		filter: ['all', lines, ['in', ['get', 'class'], ['literal', classes]]],
		layout: { 'line-join': 'round', 'line-cap': 'round' },
		paint: { 'line-color': color, 'line-width': line }
	});
	const names = (id: string, classes: string[], size: number, color: string, minzoom: number): LayerSpecification => ({
		id,
		type: 'symbol',
		source: 'map',
		'source-layer': 'place',
		minzoom,
		filter: ['in', ['get', 'class'], ['literal', classes]],
		layout: { 'text-field': english, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, 'text-padding': 12, 'text-anchor': 'top', 'text-offset': [0, 0.5] },
		paint: { 'text-color': color, 'text-halo-color': MAP.halo, 'text-halo-width': 1.6 }
	});
	const highways = ['motorway', 'trunk'];
	const main = ['primary'];
	const small = ['secondary', 'tertiary'];
	const lanes = ['minor', 'service'];
	return {
		version: 8,
		glyphs: lettersUrl,
		sources: {
			map: { type: 'vector', url: tilesUrl },
			glow
		},
		layers: [
			{ id: 'land', type: 'background', paint: { 'background-color': MAP.land } },
			{
				id: 'towns-area',
				type: 'fill',
				source: 'map',
				'source-layer': 'landuse',
				filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial']]],
				paint: { 'fill-color': MAP.town }
			},
			{ id: 'woods', type: 'fill', source: 'map', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': MAP.wood } },
			{ id: 'parks', type: 'fill', source: 'map', 'source-layer': 'park', paint: { 'fill-color': MAP.park, 'fill-opacity': 0.9 } },
			{ id: 'glow', type: 'raster', source: 'glow', paint: glowPaint },
			{ id: 'water', type: 'fill', source: 'map', 'source-layer': 'water', paint: { 'fill-color': MAP.water } },
			{
				id: 'rivers',
				type: 'line',
				source: 'map',
				'source-layer': 'waterway',
				minzoom: 8,
				filter: ['all', lines, ['==', ['get', 'class'], 'river']],
				paint: { 'line-color': MAP.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 14, 3] }
			},
			// Edges first, then the roads over them, least important first, so a highway runs over the lane it crosses.
			roads('lanes-edge', lanes, MAP.roadEdge, width(0.6, 6), 12),
			roads('small-roads-edge', small, MAP.roadEdge, width(1, 9), 9),
			roads('main-roads-edge', main, MAP.roadEdge, width(1.6, 12), 6),
			roads('highways-edge', highways, MAP.highwayEdge, width(2, 14), 5),
			roads('lanes', lanes, MAP.road, width(0.3, 4.5), 12),
			roads('small-roads', small, MAP.road, width(0.5, 7), 9),
			roads('main-roads', main, MAP.road, width(1, 9.5), 6),
			roads('highways', highways, MAP.highway, width(1.2, 11), 5),
			{
				id: 'seas',
				type: 'symbol',
				source: 'map',
				'source-layer': 'water_name',
				filter: ['in', ['get', 'class'], ['literal', ['ocean', 'sea', 'bay']]],
				layout: { 'text-field': english, 'text-font': ['Noto Sans Italic'], 'text-size': 13, 'text-max-width': 6, 'text-letter-spacing': 0.05 },
				paint: { 'text-color': MAP.waterName, 'text-halo-color': MAP.water, 'text-halo-width': 1 }
			},
			names('villages', ['village'], 12, MAP.nameQuiet, 10),
			names('towns', ['town'], 12.5, MAP.name, 8),
			names('cities', ['city'], 14.5, MAP.nameStrong, 4)
		]
	};
}

/** The colour the sea is drawn in. Used to cover what the map must not show. */
export const SEA = MAP.water;

/**
 * Explore's map: Cosmos's own style, with one shape drawn above everything in the colour of the sea, so a corner of
 * the six states' box that holds another country shows only sea (src/lib/map/region.ts, EXPLORE_MASK).
 */
export function exploreStyle(provider: MapProvider, glow: GlowSource, mask: BoundingBox): StyleSpecification {
	const base = mapStyle(provider, glow);
	const { west, south, east, north } = mask;
	return {
		...base,
		sources: {
			...base.sources,
			mask: {
				type: 'geojson',
				data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }
			}
		},
		layers: [...base.layers, { id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': SEA, 'fill-opacity': 1, 'fill-antialias': false } }]
	};
}
