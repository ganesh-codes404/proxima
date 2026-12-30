import type { GeoPoint } from '../core/contracts.ts';

// Finding a place in the six states by name, however it is spelled, or by coordinates. Everything happens on the
// phone: what people type is never sent anywhere. The places come from OpenStreetMap, filed by the pipeline's places
// step (pipeline/cosmos_pipeline/gazetteer.py) under every word of their names worth searching by. The filing rules
// travel with the data, in places/index.json, so the two can never drift apart.

/** What places/index.json says about the files. */
export type PlaceIndex = {
	kinds: string[];
	/** [district, state] for each district number an entry gives. District is empty where no district covers it. */
	districts: [string, string][];
	files: string[];
	filing: { common: string[]; swap: Record<string, string>; shortest: number };
};

/** [name, other names joined by |, kind, latitude, longitude, district, height in metres or null] */
export type PlaceEntry = [string, string, number, number, number, number, number | null];

export type FoundPlace = {
	name: string;
	/** The other name that matched what was typed, when it was not the main one: "Kalawara Betta, also called Skandagiri". */
	alsoCalled: string | null;
	kind: string;
	at: GeoPoint;
	heightM: number | null;
	district: string | null;
	state: string;
	/** How well it matched, 0 to about 1.1. Only for ordering. */
	score: number;
};

export type Filing = { common: Set<string>; swap: Record<string, string>; shortest: number };
export const filingOf = (index: PlaceIndex): Filing => ({ common: new Set(index.filing.common), swap: index.filing.swap, shortest: index.filing.shortest });

/** Lower case, accents dropped, only Latin letters and digits: as the pipeline's fold. */
export const fold = (text: string) =>
	text
		.normalize('NFKD')
		.replace(/[^\u0000-\u007f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

export const wordsOf = (name: string) => name.split(/[\s,./()\-–'’&:;]+/).filter(Boolean);

const dropH = (folded: string) => folded.replace(/(?<=[^aeiou])h/g, '');

/** The file a word is in. See the filing rules in places/index.json. */
export function fileOf(word: string, { swap }: Filing): string {
	const folded = fold(word);
	if (!folded) {
		const first = word.trim().normalize('NFC').codePointAt(0);
		return first === undefined ? 'u0000' : `u${first.toString(16).padStart(4, '0')}`;
	}
	const plain = dropH(folded);
	const rest = [...plain.slice(1)].filter((ch) => !'aeiou'.includes(ch)).map((ch) => swap[ch] ?? ch);
	return (swap[plain[0]!] ?? plain[0]!) + (rest[0] ?? '_');
}

const useful = (word: string, { common, shortest }: Filing) => {
	const folded = fold(word);
	return (folded.length >= shortest || !folded) && !common.has(folded);
};

/** Every file a place with these names is in: as the pipeline files it. */
export function filesOf(names: string[], filing: Filing): Set<string> {
	const found = new Set<string>();
	for (const name of names) {
		const words = wordsOf(name);
		const chosen = words.filter((word) => useful(word, filing));
		for (const word of chosen.length ? chosen : words.slice(0, 1)) found.add(fileOf(word, filing));
	}
	return found;
}

/** A word reduced to how it sounds, roughly, so spellings of one name meet: Skandhagiri, Scandagiri, Skandagiri. */
export function skeleton(word: string, { swap }: Filing): string {
	const plain = [...dropH(fold(word))].map((ch) => swap[ch] ?? ch).join('');
	return plain.replace(/(.)\1+/g, '$1').replace(/[aeiou]+/g, (vowels) => vowels[0]!);
}

/** Edits to turn one word into the other: a letter added, dropped, changed, or two side by side swapped. */
export function editsBetween(a: string, b: string, most = 3): number {
	if (Math.abs(a.length - b.length) > most) return most + 1;
	const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
	for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
	for (let i = 1; i <= a.length; i++) {
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
			rows[i]![j] = best;
		}
	}
	return rows[a.length]![b.length]!;
}

/** How well one typed word matches one word of a name: 1 the same, less for a near spelling, 0 not at all. */
function wordMatch(typed: string, word: string, filing: Filing): number {
	const t = fold(typed);
	const w = fold(word);
	if (!t || !w) return typed.trim().normalize('NFC') === word.trim().normalize('NFC') ? 1 : 0;
	if (t === w) return 1;
	const ts = skeleton(t, filing);
	const ws = skeleton(w, filing);
	if (ts === ws) return 0.92;
	if (ts.length >= 4 && ts.replace(/[aeiou]/g, '') === ws.replace(/[aeiou]/g, '')) return 0.85;
	if (t.length >= 3 && w.startsWith(t)) return 0.8;
	if (ts.length >= 3 && ws.startsWith(ts)) return 0.72;
	const allowed = ts.length >= 8 ? 2 : ts.length >= 5 ? 1 : 0;
	if (allowed && editsBetween(ts, ws, allowed) <= allowed) return 0.62;
	return 0;
}

/** How well a whole name matches what was typed, 0 when it does not. Typed words like "hills" count only if present. */
function nameMatch(typed: string[], name: string, filing: Filing): number {
	const words = wordsOf(name);
	const wanted = typed.filter((word) => useful(word, filing));
	const scored = (wanted.length ? wanted : typed).map((word) => Math.max(0, ...words.map((w) => wordMatch(word, w, filing))));
	if (!scored.some((score) => score > 0)) return 0;
	const plural = (word: string) => fold(word).replace(/s$/, '');
	const extra = typed.filter((word) => !useful(word, filing)).some((word) => words.some((w) => plural(w) === plural(word))) ? 0.03 : 0;
	const whole = fold(name) === fold(typed.join('')) ? 0.1 : 0;
	return scored.reduce((sum, score) => sum + score, 0) / scored.length + extra + whole;
}

/** The files to open for what was typed: one for each word worth searching by, at most four. */
export function filesFor(query: string, filing: Filing): string[] {
	const words = wordsOf(query);
	const chosen = words.filter((word) => useful(word, filing));
	return [...new Set((chosen.length ? chosen : words.slice(0, 1)).map((word) => fileOf(word, filing)))].slice(0, 4);
}

/** A nudge for close matches: someone planning a night out more likely means a hill than a hamlet of the same name. */
const KIND_NUDGE: Record<string, number> = {
	peak: 0.06, hill: 0.06, viewpoint: 0.06, fort: 0.04, 'camp site': 0.04, 'national park': 0.03, district: 0.03, city: 0.03, town: 0.02,
	hamlet: -0.04, neighbourhood: -0.04, lake: -0.02, park: -0.02
};
const latin = (name: string) => /[a-z]/i.test(name);
const KM_PER_DEGREE = 111.2;

/**
 * The places that best match what was typed, best first. Hills, peaks and viewpoints come before towns of the same
 * name: someone planning a night out more likely means the hill. `load` gives a file's entries, [] if it has none.
 */
export async function findPlaces(query: string, index: PlaceIndex, load: (file: string) => Promise<PlaceEntry[]>, most = 8): Promise<FoundPlace[]> {
	const filing = filingOf(index);
	const typed = wordsOf(query.trim());
	if (!typed.length || fold(query).length + query.replace(/[\u0000-\u007f]/g, '').length < 2) return [];
	const files = filesFor(query, filing).filter((file) => index.files.includes(file));
	const entries = (await Promise.all(files.map(load))).flat();
	const found = new Map<string, FoundPlace[]>();
	for (const [name, others, kind, lat, lon, district, heightM] of entries) {
		const names = [name, ...others.split('|').filter(Boolean)];
		let best = 0;
		let matched = name;
		for (const candidate of names) {
			const score = nameMatch(typed, candidate, filing);
			if (score > best + 1e-9) [best, matched] = [score, candidate];
		}
		if (best < 0.6) continue;
		const [districtName, state] = index.districts[district] ?? ['', ''];
		const kindName = index.kinds[kind] ?? 'place';
		// A name only in a script other than Latin is shown after its Latin one, when there is one.
		const shown = latin(name) ? name : (names.find(latin) ?? name);
		const place: FoundPlace = {
			name: shown,
			alsoCalled: matched === shown || !fold(matched) ? null : matched,
			kind: kindName,
			at: { lat, lon },
			heightM,
			district: districtName || null,
			state,
			score: best + (KIND_NUDGE[kindName] ?? 0)
		};
		// One place mapped twice, as a point and as an outline or by two people, shows once.
		const key = `${fold(shown)}|${kindName}`;
		const twins = found.get(key) ?? [];
		const near = twins.findIndex((other) => Math.hypot(other.at.lat - lat, (other.at.lon - lon) * Math.cos((lat * Math.PI) / 180)) * KM_PER_DEGREE < 3);
		if (near < 0) found.set(key, [...twins, place]);
		else if (twins[near]!.score < place.score || (twins[near]!.score === place.score && (place.heightM ?? 0) > (twins[near]!.heightM ?? 0))) twins[near] = place;
	}
	const kindRank = (place: FoundPlace) => index.kinds.indexOf(place.kind);
	return [...found.values()]
		.flat()
		.toSorted((a, b) => b.score - a.score || kindRank(a) - kindRank(b) || a.name.length - b.name.length || a.name.localeCompare(b.name))
		.slice(0, most);
}

const NUMBER = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;

/**
 * Coordinates in what was typed or pasted: "13.4173, 77.6827", "13.4173 N 77.6827 E", "13°25'02"N 77°40'58"E", or a map
 * link with "@13.41,77.68" or "q=13.41,77.68" in it. Null when there are none, or they are not a place on Earth.
 */
export function coordinatesIn(text: string): GeoPoint | null {
	const clean = text.trim();
	const linked = /(?:@|[?&](?:q|ll|query|center|destination)=)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i.exec(clean);
	if (linked) return checked(Number(linked[1]), Number(linked[2]));

	const dms = String.raw`(\d{1,3})\s*[°º:d ]\s*(\d{1,2})\s*['′m: ]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:["″s]|'')?)?\s*([NSEW])`;
	const both = new RegExp(`^${dms}[\\s,;]+${dms}$`, 'i').exec(clean);
	if (both) {
		const part = (d: string, m: string, s: string | undefined, hemisphere: string) =>
			(Number(d) + Number(m) / 60 + Number(s ?? 0) / 3600) * (/[SW]/i.test(hemisphere) ? -1 : 1);
		const first = part(both[1]!, both[2]!, both[3], both[4]!);
		const second = part(both[5]!, both[6]!, both[7], both[8]!);
		return /[EW]/i.test(both[4]!) ? checked(second, first) : checked(first, second);
	}

	const decimal = new RegExp(`^(${NUMBER})\\s*°?\\s*([NS])?[\\s,;]+(${NUMBER})\\s*°?\\s*([EW])?$`, 'i').exec(clean);
	if (decimal && (decimal[1]!.includes('.') || decimal[3]!.includes('.') || decimal[2] || decimal[4])) {
		const lat = Number(decimal[1]) * (/s/i.test(decimal[2] ?? '') ? -1 : 1);
		const lon = Number(decimal[3]) * (/w/i.test(decimal[4] ?? '') ? -1 : 1);
		return checked(lat, lon);
	}
	return null;
}

const checked = (lat: number, lon: number): GeoPoint | null =>
	Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
