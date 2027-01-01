import type { Place } from './catalogue.ts';

// Places to eat and to stay near each place, and how good the ground is for a tent, from OpenStreetMap
// (src/content/states/comforts.json, made by the pipeline). Nobody has checked them: the file's own sentence says
// so, and every screen that shows them shows that sentence too, never folded away. Campability judges the ground,
// never permission.

export type Listing = {
	kind: string;
	name?: string;
	localName?: string;
	km: number;
	lat: number;
	lon: number;
	/** OpenStreetMap's own reference, "node/123" or "way/456". */
	osm: string;
	openingHours?: string;
};
export type Comforts = { food: Listing[]; sleep: Listing[]; camp?: { score: number; parts: Record<string, number>; words: string[] } };
export type ComfortsFile = { notChecked: string; places: Record<string, Comforts> };

let loading: Promise<ComfortsFile> | null = null;
export function loadComforts(): Promise<ComfortsFile> {
	loading ??= import('#content/states/comforts.json').then((file) => file.default as unknown as ComfortsFile);
	return loading;
}

/** A best spot is filed by its position as the spots file writes it; a dark area by its id. */
export const comfortsKey = (place: Pick<Place, 'kind' | 'id' | 'at'>) => (place.kind === 'area' ? place.id : `${place.at.lat},${place.at.lon}`);

/** The name to show: the English one, else the local one, else what kind of place it is. */
export const listingName = (listing: Listing) => listing.name ?? listing.localName ?? `${listing.kind[0]!.toUpperCase()}${listing.kind.slice(1)}`;

export const osmLink = (listing: Listing) => `https://www.openstreetmap.org/${listing.osm}`;

/** Campability in words, for a beginner: never "allowed", only what the ground is like. */
export function campWords(score: number): string {
	if (score >= 7) return 'Good ground for a tent';
	if (score >= 4) return 'Some ground for a tent';
	if (score >= 1.5) return 'Poor ground for a tent';
	return 'No ground for a tent';
}
