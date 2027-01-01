import type { GeoPoint } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';
import type { DarknessAt } from '../map/darkness.ts';
import { glowBand, NATURAL_SKY } from '../map/glow.ts';
import { darknessLevel, darknessMoment, skyMagnitude, type DarknessLevel } from '../planner/darkness.ts';
import { areaName, cautionWords, type DarkArea, type RegionAreas } from '../regions/areas.ts';
import type { Spot } from '../spot/load.ts';
import type { BestSpot, SpotsFile } from '../spot/spots.ts';
import { spotId } from './ids.ts';

// Every place Explore can show: the best spots Cosmos found in the six states, and the darkest areas each region's
// trips reach. Nobody has checked any of them, and every screen that shows one says so. Each place keeps only what
// the data really says about it; what is not known stays null.

export type Photo = {
	file: string;
	title: string;
	width: number;
	height: number;
	page: string;
	author: string;
	licence: string;
	licenceUrl: string | null;
	/** How far from the place it was taken, km. */
	km: number;
	year: number | null;
};
export type Photos = { card: string; photos: Photo[] };

export type Place = {
	id: string;
	kind: 'spot' | 'area';
	name: string;
	alsoCalled: string | null;
	/** The map's kind: peak, hill, viewpoint, fort. Null for an area. */
	mapKind: string | null;
	at: GeoPoint;
	district: string | null;
	state: string | null;
	/** The region whose trips reach it, for an area. */
	regionId: string | null;
	heightM: number | null;
	darkness: DarknessAt;
	level: DarknessLevel;
	/** The share of a truly dark sky's stars on a moonless night, by the two models of town light. */
	stars: [number, number];
	/** How often nights are clear here, in 10, over the year; null when not worked out. */
	clearPct: number | null;
	/** Km in a straight line to the nearest road or track, and to a proper road. Null when not known. */
	roadKm: number | null;
	pavedKm: number | null;
	/** The land's average height all round and its highest to the south, degrees. Null when not known. */
	landMean: number | null;
	southMost: number | null;
	/** Restricted land nearby, in plain words. Never folded away. */
	cautions: string[];
};

const latinName = (spot: BestSpot) =>
	/[a-z]/i.test(spot.name) ? spot.name : (spot.others.split('|').find((name) => /[a-z]/i.test(name)) ?? spot.name);

function starsOf(darkness: DarknessAt): [number, number] {
	const { moonless } = darknessMoment(darkness, null);
	return [moonless.low, moonless.high];
}

export function fromSpot(spot: BestSpot): Place {
	const name = latinName(spot);
	const darkness: DarknessAt = { brightness: spot.glow, timesNatural: spot.glow / NATURAL_SKY, band: glowBand(spot.glow), second: spot.second, change: null };
	const moment = darknessMoment(darkness, null);
	return {
		id: spotId(spot),
		kind: 'spot',
		name,
		alsoCalled: name === spot.name ? spot.others.split('|').find(Boolean) || null : spot.name,
		mapKind: spot.kind,
		at: { lat: spot.lat, lon: spot.lon },
		district: spot.district,
		state: spot.state,
		regionId: null,
		heightM: spot.heightM,
		darkness,
		level: darknessLevel(moment.moonless.low),
		stars: [moment.moonless.low, moment.moonless.high],
		clearPct: spot.clearPct,
		roadKm: spot.roadKm,
		pavedKm: spot.pavedKm,
		landMean: spot.landMean,
		southMost: spot.southMost,
		cautions: []
	};
}

export function fromArea(id: string, area: DarkArea, regionId: string, regionName: string): Place {
	const stars = starsOf(area.darkness);
	return {
		id,
		kind: 'area',
		name: areaName(area),
		alsoCalled: null,
		mapKind: null,
		at: area.at,
		district: null,
		state: regionName,
		regionId,
		heightM: null,
		darkness: area.darkness,
		level: darknessLevel(stars[0]),
		stars,
		clearPct: null,
		roadKm: null,
		pavedKm: null,
		landMean: null,
		southMost: null,
		cautions: area.cautions.map(cautionWords)
	};
}

const regionAreas = import.meta.glob<RegionAreas>('/src/content/regions/*/areas.json', { import: 'default' });
const REGION_NAMES: Record<string, string> = { bengaluru: 'Near Bengaluru', hyderabad: 'Near Hyderabad' };

let loading: Promise<Place[]> | null = null;
/** Every place, loaded once and kept. */
export function loadCatalogue(): Promise<Place[]> {
	loading ??= (async () => {
		const spots = ((await import('#content/states/spots.json')).default as unknown as SpotsFile).spots.map(fromSpot);
		const areas: Place[] = [];
		for (const [path, load] of Object.entries(regionAreas)) {
			const regionId = path.split('/').at(-2)!;
			const file = await load();
			for (const [id, area] of Object.entries(file.areas)) areas.push(fromArea(id, area, regionId, REGION_NAMES[regionId] ?? regionId));
		}
		// Two names for one place would read as two places: keep the first of any that sit within 300 m.
		const all = [...spots, ...areas];
		return all.filter((place, i) => !all.slice(0, i).some((other) => other.name === place.name && kmBetween(other.at, place.at) < 0.3));
	})();
	return loading;
}

let photos: Promise<Record<string, Photos>> | null = null;
export function loadPhotos(): Promise<Record<string, Photos>> {
	photos ??= import('#content/photos.json').then((file) => (file.default as unknown as { places: Record<string, Photos> }).places);
	return photos;
}

/** What the place is, in a few words: "Peak, 1,250 m · Chikkamagaluru, Karnataka". */
export function placeLine(place: Pick<Place, 'mapKind' | 'heightM' | 'district' | 'state' | 'kind'>): string {
	const what = place.mapKind ? `${place.mapKind[0]!.toUpperCase()}${place.mapKind.slice(1)}${place.heightM ? `, ${place.heightM.toLocaleString('en-IN')} m` : ''}` : place.kind === 'area' ? 'Dark area' : '';
	const where = [place.district, place.state].filter(Boolean).join(', ');
	return [what, where].filter(Boolean).join(' · ');
}

/** The darkness of a place, as what you would see. A beginner never needs a scale to read it. */
export const seeWords: Record<DarknessLevel, string> = {
	excellent: 'The Milky Way, clear to the eye',
	good: 'The Milky Way, faintly',
	'some-glow': 'Bright stars and planets',
	bright: 'Only the brightest stars'
};
/** The same, longer, for a place's own page. */
export const seeSentence: Record<DarknessLevel, string> = {
	excellent: 'On a moonless night the sky here is dark enough to see the Milky Way as a band of light with your own eyes, and thousands of stars.',
	good: 'On a moonless night you should make out the Milky Way faintly, and many more stars than in any town.',
	'some-glow': 'Light from towns brightens the sky here. The bright stars, the planets and the Moon are easy; the Milky Way is lost or very faint.',
	bright: 'The sky here is bright with town light. Expect the Moon, the planets and only the brightest stars.'
};

/**
 * The Bortle class, for the curious: estimated from the modelled sky brightness overhead with the usual table of
 * sky quality readings (magnitudes per square arcsecond). The scale is meant to be judged by eye, so it is a guide.
 */
export function bortleOf(darkness: Pick<DarknessAt, 'brightness'>): { bortle: number; magnitude: number } {
	const magnitude = skyMagnitude(NATURAL_SKY + Math.max(0, darkness.brightness));
	const ends = [21.99, 21.89, 21.69, 20.49, 19.5, 18.94, 18.38, 17.8];
	const bortle = ends.findIndex((end) => magnitude >= end);
	return { bortle: bortle === -1 ? 9 : bortle + 1, magnitude };
}

/** The spot the night report needs. */
export const spotOf = (place: Place): Spot => ({
	name: place.name,
	alsoCalled: place.alsoCalled,
	kind: place.mapKind,
	at: place.at,
	heightM: place.heightM,
	district: place.district,
	state: place.kind === 'area' ? null : place.state
});

/** How far a place is from a point, km in a straight line. */
export const kmFrom = (place: Pick<Place, 'at'>, from: GeoPoint) => kmBetween(place.at, from);

/** A place's own page. Places Cosmos lists go by id; any other spot carries its name and position after "#". */
export const placeHref = (id: string) => `/place#id=${encodeURIComponent(id)}`;
export function spotHref(spot: Spot): string {
	const parts = new URLSearchParams();
	parts.set('at', `${spot.at.lat.toFixed(4)},${spot.at.lon.toFixed(4)}`);
	parts.set('name', spot.name);
	if (spot.alsoCalled) parts.set('also', spot.alsoCalled);
	if (spot.kind) parts.set('kind', spot.kind);
	if (spot.heightM) parts.set('h', String(spot.heightM));
	if (spot.district) parts.set('district', spot.district);
	if (spot.state) parts.set('state', spot.state);
	return `/place#${parts}`;
}
