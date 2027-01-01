import type { Spot } from '../spot/load.ts';
import { loadCatalogue, spotOf, type Place } from './catalogue.ts';

// Which place an address names: a place Cosmos lists, by id, or any spot by its name and position, as the old
// Planner wrote them after "#". Read on the device only: browsers never send what follows "#".

export type Named = { id: string | null; place: Place | null; spot: Spot };

export async function placeFromHash(hash: string): Promise<Named | null> {
	const parts = new URLSearchParams(hash.replace(/^#/, ''));
	const id = parts.get('id');
	if (id) {
		const place = (await loadCatalogue()).find((p) => p.id === id) ?? null;
		return place ? { id, place, spot: spotOf(place) } : null;
	}
	const [lat, lon] = (parts.get('at') ?? '').split(',').map(Number);
	if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat!) > 90 || Math.abs(lon!) > 180) return null;
	const height = Number(parts.get('h'));
	return {
		id: null,
		place: null,
		spot: {
			name: parts.get('name') || `${lat!.toFixed(4)}° N, ${lon!.toFixed(4)}° E`,
			alsoCalled: parts.get('also'),
			kind: parts.get('kind'),
			at: { lat: lat!, lon: lon! },
			heightM: Number.isFinite(height) && height > 0 ? height : null,
			district: parts.get('district'),
			state: parts.get('state')
		}
	};
}

/** The night asked for after "#", when it is a real date. */
export const dateFromHash = (hash: string) => {
	const date = new URLSearchParams(hash.replace(/^#/, '')).get('date');
	return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
};
