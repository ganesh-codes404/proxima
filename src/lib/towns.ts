import type { City } from '#content/cities.ts';
import type { GeoPoint } from './core/contracts.ts';

type Row = [id: number, name: string, state: string, lat: number, lon: number, formerName?: string];
export type Town = City & { formerName?: string | undefined };

/** Every listed town, largest first. Loaded only when someone changes city. */
export async function loadTowns(): Promise<Town[]> {
	const rows = (await import('#content/towns.json')).default as unknown as Row[];
	return rows.map(([id, name, state, lat, lon, formerName]) => ({ id: String(id), name, state, at: { lat, lon }, formerName }));
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function searchTowns(towns: Town[], text: string, most = 8): Town[] {
	const wanted = plain(text);
	if (!wanted) return [];
	const names = (town: Town) => [town.name, town.formerName ?? ''].map(plain);
	const starts = towns.filter((town) => names(town).some((name) => name.startsWith(wanted)));
	const contains = towns.filter((town) => !starts.includes(town) && names(town).some((name) => name.includes(wanted)));
	return [...starts, ...contains].slice(0, most);
}

/** The closest listed town, or null when the point is far from all of them. */
export function nearestTown(towns: Town[], { lat, lon }: GeoPoint): Town | null {
	const shrink = Math.cos((lat * Math.PI) / 180);
	const km = (town: Town) => 111 * Math.hypot(town.at.lat - lat, (town.at.lon - lon) * shrink);
	const closest = towns.reduce((a, b) => (km(b) < km(a) ? b : a));
	return km(closest) < 100 ? closest : null;
}

const KEY = 'cosmos:city';

/** Remembers the chosen town on this device. Never a person's own coordinates. */
export function rememberCity({ id, name, state, at }: City) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ id, name, state, at }));
	} catch {
		// Private browsing can refuse storage. The choice then lasts until the page closes.
	}
}

export function rememberedCity(): City | null {
	try {
		const city = JSON.parse(localStorage.getItem(KEY) ?? 'null') as City | null;
		const usable =
			city && typeof city.id === 'string' && typeof city.name === 'string' && typeof city.state === 'string' &&
			city.at?.lat > 6 && city.at.lat < 38 && city.at.lon > 68 && city.at.lon < 98;
		return usable ? city : null;
	} catch {
		return null;
	}
}
