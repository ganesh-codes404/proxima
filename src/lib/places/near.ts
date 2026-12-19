import { cities, type City } from '#content/cities.ts';
import type { GeoPoint, Place } from '../core/contracts.ts';

export function kmBetween(a: GeoPoint, b: GeoPoint): number {
	const shrink = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
	return 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * shrink);
}

/** The city whose places suit this town. Null when the town is too far for that city's drive times to help. */
export function homeCity(at: GeoPoint): City | null {
	const closest = cities.reduce((a, b) => (kmBetween(b.at, at) < kmBetween(a.at, at) ? b : a));
	return kmBetween(closest.at, at) < 50 ? closest : null;
}

export const byDrive = (a: Place, b: Place) => (a.drive?.minutes ?? Infinity) - (b.drive?.minutes ?? Infinity);
/** A place with no known drive time is left out, because we cannot say it is close enough. */
export const withinDrive = (places: Place[], minutes: number | null) =>
	minutes === null ? places : places.filter(({ drive }) => drive && drive.minutes <= minutes);

export type Pin = { at: GeoPoint; ids: string[]; numbers: number[]; names: string[] };

/** One pin for each numbered place. Places within 5 km share a pin, because theirs would sit on top of each other. */
export function pinsFor(places: Place[]): Pin[] {
	const pins: Pin[] = [];
	places.forEach(({ id, name, at }, i) => {
		const shared = pins.find((pin) => kmBetween(pin.at, at) < 5);
		if (shared) {
			shared.ids.push(id);
			shared.numbers.push(i + 1);
			shared.names.push(name);
		} else pins.push({ at, ids: [id], numbers: [i + 1], names: [name] });
	});
	return pins;
}
