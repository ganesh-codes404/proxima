import type { Destination, GeoPoint } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';

export const byDrive = (a: Destination, b: Destination) => (a.drive?.value.minutes ?? Infinity) - (b.drive?.value.minutes ?? Infinity);
/** A destination with no known drive time is left out, because we cannot say it is close enough. */
export const withinDrive = (destinations: Destination[], minutes: number | null) =>
	minutes === null ? destinations : destinations.filter(({ drive }) => drive && drive.value.minutes <= minutes);

export type Pin = { at: GeoPoint; ids: string[]; numbers: number[]; names: string[] };

/** One pin for each numbered destination. Those within 5 km share a pin, because theirs would sit on top of each other. */
export function pinsFor(destinations: Destination[]): Pin[] {
	const pins: Pin[] = [];
	destinations.forEach(({ id, name, at }, i) => {
		const shared = pins.find((pin) => kmBetween(pin.at, at) < 5);
		if (shared) {
			shared.ids.push(id);
			shared.numbers.push(i + 1);
			shared.names.push(name);
		} else pins.push({ at, ids: [id], numbers: [i + 1], names: [name] });
	});
	return pins;
}
