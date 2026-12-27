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
 * Cosmos draws its own few layers instead of borrowing a ready-made style. The map data holds borders that
 * India disputes, and a layer that is not listed here can never appear. tests/map.test.ts guards this.
 */
export function mapStyle({ tilesUrl, lettersUrl }: MapProvider, glow: GlowSource): StyleSpecification {
	const roads = (id: string, classes: string[], color: string, width: number, minzoom: number): LayerSpecification => ({
		id,
		type: 'line',
		source: 'map',
		'source-layer': 'transportation',
		minzoom,
		filter: ['in', ['get', 'class'], ['literal', classes]],
		paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, width / 2, 12, width * 2.5] }
	});
	const names = (id: string, classes: string[], size: number, minzoom: number): LayerSpecification => ({
		id,
		type: 'symbol',
		source: 'map',
		'source-layer': 'place',
		minzoom,
		filter: ['in', ['get', 'class'], ['literal', classes]],
		layout: { 'text-field': english, 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, 'text-padding': 12, 'text-anchor': 'top', 'text-offset': [0, 0.5] },
		paint: { 'text-color': '#d8d6d0', 'text-halo-color': '#0e0f10', 'text-halo-width': 1.5 }
	});
	return {
		version: 8,
		glyphs: lettersUrl,
		sources: {
			map: { type: 'vector', url: tilesUrl },
			glow
		},
		layers: [
			{ id: 'land', type: 'background', paint: { 'background-color': '#0e0f10' } },
			{ id: 'glow', type: 'raster', source: 'glow', paint: { 'raster-opacity': 0.8, 'raster-fade-duration': 0 } },
			{ id: 'water', type: 'fill', source: 'map', 'source-layer': 'water', paint: { 'fill-color': '#1b2a44', 'fill-opacity': 0.85 } },
			roads('main-roads', ['motorway', 'trunk', 'primary'], '#85888d', 1.2, 5),
			roads('small-roads', ['secondary', 'tertiary'], '#55585e', 0.8, 9),
			roads('lanes', ['minor', 'service', 'track'], '#3a3c42', 0.6, 12),
			names('villages', ['village'], 12, 10),
			names('towns', ['town'], 12.5, 8),
			names('cities', ['city'], 14, 5)
		]
	};
}
