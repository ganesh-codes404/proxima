import type { RegionDarkness } from '../map/darkness.ts';
import { readGrid, type DarknessGrid } from '../map/grid.ts';
import type { RegionAreas } from './areas.ts';
import type { RegionHorizon } from './horizon.ts';
import type { TravelFile } from './travel.ts';

// A region's data files, loaded only when the Plan screen needs them. Each travel file covers the starting points
// in one 10 km square and is fetched on its own, so the host learns no more than that square (docs/ARCHITECTURE.md,
// section 9). In the iPhone app every file is already on the phone.

const travel = import.meta.glob<TravelFile>('/src/content/regions/*/travel/*.json', { import: 'default' });
const darkness = import.meta.glob<RegionDarkness>('/src/content/regions/*/darkness.json', { import: 'default' });
const horizons = import.meta.glob<RegionHorizon>('/src/content/regions/*/horizon.json', { import: 'default' });
const overlays = import.meta.glob<string>('/src/content/regions/*/darkness.pmtiles', { query: '?url', import: 'default', eager: true });
const areas = import.meta.glob<RegionAreas>('/src/content/regions/*/areas.json', { import: 'default' });
const grids = import.meta.glob<string>('/src/content/regions/*/darkness-grid.bin', { query: '?url', import: 'default', eager: true });

export type RegionFiles = {
	travel(group: string): Promise<TravelFile>;
	darkness(): Promise<RegionDarkness>;
	horizon(): Promise<RegionHorizon>;
	/** The darkness overlay, as one file of map tiles. */
	overlayUrl: string;
	/** The darkest areas trips reach (Phase 11), or null when the pipeline has not made them. */
	areas(): Promise<RegionAreas | null>;
	/** The sky glow over the whole map area, fetched only when the person chooses a spot of their own. */
	grid(darkness: RegionDarkness): Promise<DarknessGrid | null>;
};

/** The files of a region, or null when the pipeline has not made them. */
export function regionFiles(regionId: string): RegionFiles | null {
	const folder = `/src/content/regions/${regionId}`;
	const loadDarkness = darkness[`${folder}/darkness.json`];
	const loadHorizon = horizons[`${folder}/horizon.json`];
	const overlayUrl = overlays[`${folder}/darkness.pmtiles`];
	if (!loadDarkness || !loadHorizon || !overlayUrl) return null;
	return {
		async travel(group) {
			const load = travel[`${folder}/travel/${group}.json`];
			if (!load) throw new Error(`There is no travel file for ${group}`);
			return load();
		},
		darkness: loadDarkness,
		horizon: loadHorizon,
		overlayUrl,
		areas: async () => (areas[`${folder}/areas.json`] ? areas[`${folder}/areas.json`]!() : null),
		async grid(darkness) {
			const url = grids[`${folder}/darkness-grid.bin`];
			if (!url || !darkness.grid) return null;
			const response = await fetch(url);
			if (!response.ok) throw new Error(`The darkness grid did not load: ${response.status}`);
			return readGrid(darkness.grid, await response.arrayBuffer(), darkness.change);
		}
	};
}
