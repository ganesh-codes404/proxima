import {
	AstroTime,
	Body,
	Equator,
	Horizon,
	Illumination,
	Observer,
	SearchAltitude,
	SearchRiseSet
} from 'astronomy-engine';
import type { BodyName, BodyPosition, GeoPoint, Night } from '../core/contracts.ts';
import { addDays, nightOf, nightSpan } from '../core/night.ts';

// The sky is properly dark once the Sun is 18 degrees below the horizon.
const DARK_SUN_ALTITUDE = -18;
const RISE = 1;
const SET = -1;

// Height above sea level changes these results by far less than a minute, so it is left out.
export const observerAt = ({ lat, lon }: GeoPoint) => new Observer(lat, lon, 0);

export function position(body: BodyName, at: GeoPoint, time: Date): BodyPosition {
	const when = new AstroTime(time);
	const observer = observerAt(at);
	const { ra, dec } = Equator(Body[body], when, observer, true, true);
	const { altitude, azimuth } = Horizon(when, observer, ra, dec);
	const { mag, phase_fraction } = Illumination(Body[body], when);
	return { body, altitude, azimuth, magnitude: mag, lit: phase_fraction };
}

export function night(at: GeoPoint, date: string): Night {
	const { start, end } = nightSpan(date);
	const observer = observerAt(at);
	const midnight = new Date((start.getTime() + end.getTime()) / 2);

	const riseOrSet = (body: Body, direction: number) =>
		within(SearchRiseSet(body, observer, direction, start, 1));
	const sunReachesDark = (direction: number) =>
		within(SearchAltitude(Body.Sun, observer, direction, start, 1, DARK_SUN_ALTITUDE));
	const within = (found: AstroTime | null) => (found && found.date < end ? found.date : null);

	return {
		date,
		sunset: riseOrSet(Body.Sun, SET),
		darkFrom: sunReachesDark(SET),
		darkUntil: sunReachesDark(RISE),
		sunrise: riseOrSet(Body.Sun, RISE),
		moonrise: riseOrSet(Body.Moon, RISE),
		moonset: riseOrSet(Body.Moon, SET),
		moonLit: position('Moon', at, midnight).lit
	};
}

/**
 * The night someone means when they open Cosmos and think "tonight".
 * Before sunrise that is the night still going on. After sunrise it is the coming evening.
 */
export function tonight(at: GeoPoint, now: Date): Night {
	const current = night(at, nightOf(now));
	const isOver = current.sunrise !== null && now >= current.sunrise;
	return isOver ? night(at, addDays(current.date, 1)) : current;
}

/** When the Sun reaches 6 and 12 degrees below the horizon, evening and morning, for the night of `date`. */
export function twilight(at: GeoPoint, date: string): { civilDusk: Date | null; nauticalDusk: Date | null; nauticalDawn: Date | null; civilDawn: Date | null } {
	const { start, end } = nightSpan(date);
	const observer = observerAt(at);
	const reach = (direction: number, altitude: number) => {
		const found = SearchAltitude(Body.Sun, observer, direction, start, 1, altitude);
		return found && found.date < end ? found.date : null;
	};
	return { civilDusk: reach(SET, -6), nauticalDusk: reach(SET, -12), nauticalDawn: reach(RISE, -12), civilDawn: reach(RISE, -6) };
}

/** Where the Sun appears, with the air's bending of light near the horizon, as sunset and sunrise times count it. */
export function apparentSun(at: GeoPoint, time: Date): { altitude: number; azimuth: number } {
	const when = new AstroTime(time);
	const observer = observerAt(at);
	const { ra, dec } = Equator(Body.Sun, when, observer, true, true);
	const { altitude, azimuth } = Horizon(when, observer, ra, dec, 'normal');
	return { altitude, azimuth };
}
