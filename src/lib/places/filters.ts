import type { GeoPoint } from '../core/contracts.ts';
import { kmFrom, type Place } from './catalogue.ts';

// Explore's filters, in everyday words, each with the rule behind it said plainly. A filter only uses what the data
// really says about a place; a place where the data is silent does not pass.

export type FilterId = 'nearby' | 'weekend' | 'dark' | 'easy' | 'views' | 'beginners';
export type Filter = { id: FilterId; label: string; rule: string; passes: (place: Place, km: number) => boolean };

const NEAR_KM = 120;
const easy = (place: Place) => (place.kind === 'area' ? place.cautions.length === 0 : place.pavedKm !== null && place.pavedKm <= 0.5);
const dark = (place: Place) => place.level === 'excellent' || place.level === 'good';

export const filters: Filter[] = [
	{ id: 'nearby', label: 'Nearby', rule: `Within ${NEAR_KM} km in a straight line.`, passes: (_, km) => km <= NEAR_KM },
	{ id: 'weekend', label: 'Weekend getaway', rule: '120 to 400 km away: worth a night away.', passes: (_, km) => km > NEAR_KM && km <= 400 },
	{ id: 'dark', label: 'Dark skies', rule: 'Dark enough to see the Milky Way on a moonless night.', passes: (place) => dark(place) },
	{ id: 'easy', label: 'Easy to reach', rule: 'A proper road within 500 m on the map, and no restricted land nearby.', passes: (place) => easy(place) },
	{
		id: 'views',
		label: 'Best views',
		rule: 'Low land all round and open to the south, where the Milky Way’s centre rides.',
		passes: (place) => place.landMean !== null && place.southMost !== null && place.landMean <= 1.5 && place.southMost <= 3
	},
	{
		id: 'beginners',
		label: 'Great for beginners',
		rule: 'Within 150 km, easy to reach, and dark enough for the Milky Way.',
		passes: (place, km) => km <= 150 && easy(place) && dark(place)
	}
];

export type Sort = 'best' | 'near' | 'dark';
const rank = { excellent: 0, good: 1, 'some-glow': 2, bright: 3 } as const;

/**
 * "Recommended": the darker and the nearer the better, with 150 km counting as much as one step of darkness, and a
 * place someone has photographed a little ahead of an equal one without. An order, never a score shown to anyone.
 */
const worth = (place: Place, km: number, photographed: boolean) => rank[place.level] + km / 150 - (photographed ? 0.5 : 0);

/** The places that pass every chosen filter, with their distance, in the chosen order. */
export function choose(places: Place[], from: GeoPoint, chosen: FilterId[], sort: Sort, photographed: (id: string) => boolean = () => false) {
	const rules = filters.filter(({ id }) => chosen.includes(id));
	const order = {
		best: (a: Placed, b: Placed) => worth(a.place, a.km, photographed(a.place.id)) - worth(b.place, b.km, photographed(b.place.id)),
		near: (a: Placed, b: Placed) => a.km - b.km,
		dark: (a: Placed, b: Placed) => rank[a.place.level] - rank[b.place.level] || b.place.stars[0] - a.place.stars[0] || a.km - b.km
	}[sort];
	return places
		.map((place) => ({ place, km: kmFrom(place, from) }))
		.filter(({ place, km }) => rules.every(({ passes }) => passes(place, km)))
		.toSorted(order);
}
type Placed = { place: Place; km: number };

/** Explore's choices, after "#" in its address: filters, order, the night, and whether the glow is shown. */
export function readChoices(hash: string) {
	const parts = new URLSearchParams(hash.replace(/^#/, ''));
	const ids = new Set(filters.map(({ id }) => id));
	const date = parts.get('date');
	return {
		chosen: (parts.get('f') ?? '').split(',').filter((id): id is FilterId => ids.has(id as FilterId)),
		sort: (['near', 'dark'].includes(parts.get('sort') ?? '') ? parts.get('sort') : 'best') as Sort,
		date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
		glow: parts.get('glow') !== '0'
	};
}
export function writeChoices({ chosen, sort, date, glow }: ReturnType<typeof readChoices>): string {
	const parts = new URLSearchParams();
	if (chosen.length) parts.set('f', chosen.join(','));
	if (sort !== 'best') parts.set('sort', sort);
	if (date) parts.set('date', date);
	if (!glow) parts.set('glow', '0');
	return parts.toString();
}
