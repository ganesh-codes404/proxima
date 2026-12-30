import type { Destination, GeoPoint } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';

// Used by scripts/check-build.mjs after every build, and by the tests.

/** Words that must never reach the finished site: the id and name of every destination that is not published. */
export const hiddenWords = (destinations: Destination[]) =>
	destinations.filter(({ status }) => status !== 'published').flatMap(({ id, name }) => [id, name]);

/** A lead, as the pipeline writes it in research/generated/<region>/leads.json. The app itself never reads that file. */
export interface Lead {
	id: string;
	name: string;
	at?: GeoPoint;
	/** The map record it was found from, such as "node/1134502251". */
	osm?: string;
}

/**
 * Words that must never reach the app: the id and name of every lead that is not yet in the destination list.
 * Once a lead is added there, as a draft, its status decides instead.
 */
export const leadWords = (leads: Lead[], destinations: Destination[]) => {
	const listed = new Set(destinations.map(({ id }) => id));
	return leads.filter(({ id }) => !listed.has(id)).flatMap(({ id, name }) => [id, name]);
};

/** Every place a hidden word appears. A file's path counts too, because pages are named after ids. */
export const leaksIn = (files: { path: string; text: string }[], words: string[]) =>
	files.flatMap(({ path, text }) => words.filter((word) => `${path}\n${text}`.includes(word)).map((word) => `${word} in ${path}`));

/** Something the finished site must never name: an unpublished destination, or a lead not yet in the destination list. */
export interface Hidden {
	id: string;
	name: string;
	at: GeoPoint | null;
	osm: string | null;
}

export const hiddenPlaces = (destinations: Destination[], leads: Lead[]): Hidden[] => {
	const listed = new Set(destinations.map(({ id }) => id));
	return [
		...destinations.filter(({ status }) => status !== 'published').map(({ id, name, at }) => ({ id, name, at, osm: null })),
		...leads.filter(({ id }) => !listed.has(id)).map(({ id, name, at, osm }) => ({ id, name, at: at ?? null, osm: osm ?? null }))
	];
};

/**
 * Decision D7, narrowed in December 2026 by the owner: a place from the map that only shares a name with a hidden one
 * may be found by search, judged like any other and marked unchecked. The hidden place itself never: not its map
 * record, and nothing nearer it than this. A hidden place with no position hides every place sharing its name.
 */
export const SAME_PLACE_KM = 0.5;

/** An entry of the place index, as src/content/states/places/<file>.json holds it. */
export type PlaceRow = [string, string, number, number, number, number, number | null];

const isRow = (row: unknown): row is PlaceRow =>
	Array.isArray(row) &&
	row.length === 7 &&
	typeof row[0] === 'string' &&
	typeof row[1] === 'string' &&
	Number.isInteger(row[2]) &&
	typeof row[3] === 'number' &&
	typeof row[4] === 'number' &&
	Number.isInteger(row[5]) &&
	(row[6] === null || typeof row[6] === 'number');

/** Whether parsed JSON is a file of the place index: only there may a name shared with a hidden place appear. */
export const isPlaceRows = (value: unknown): value is PlaceRow[] => Array.isArray(value) && value.length > 0 && value.every(isRow);

const sharesName = (names: string[], hidden: Hidden) => names.some((name) => name.includes(hidden.id) || name.includes(hidden.name));

/** Whether a place from the map is a hidden place itself, by its map record or by lying where the hidden one lies. */
export const isHiddenPlace = (names: string[], at: GeoPoint, osm: string | null, hidden: Hidden[]) =>
	hidden.some((h) => sharesName(names, h) && (!h.at || (osm !== null && osm === h.osm) || kmBetween(at, h.at) <= SAME_PLACE_KM));

/** Every entry of a place-index file that names a hidden place where it lies: what the narrowed check still forbids. */
export const placeLeaksIn = (path: string, rows: PlaceRow[], hidden: Hidden[]) =>
	rows.flatMap(([name, others, , lat, lon]) => {
		const names = [name, ...others.split('|')].filter(Boolean);
		return hidden
			.filter((h) => sharesName(names, h) && (!h.at || kmBetween({ lat, lon }, h.at) <= SAME_PLACE_KM))
			.map((h) => `${h.name} (as ${name} at ${lat}, ${lon}) in ${path}`);
	});

/**
 * Files a built file carries folded into its text as base64 data: URLs, decoded, so the check reads them too. A word
 * hidden in base64 is still in the finished site.
 */
export const inlinedIn = (path: string, text: string) =>
	[...text.matchAll(/data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)/g)].map(([, mime, data], i) => ({
		path: `${path} (inlined ${mime} #${i + 1})`,
		text: new TextDecoder().decode(Uint8Array.from(atob(data!), (c) => c.charCodeAt(0)))
	}));
