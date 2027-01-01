import { meteorShowers } from '#content/meteor-showers.ts';
import type { HourWeather, PublishedDestination, Region } from '#lib/core/contracts.ts';
import { nightSpan } from '#lib/core/night.ts';
import type { DarknessAt } from '#lib/map/darkness.ts';
import { glowBand, NATURAL_SKY } from '#lib/map/glow.ts';
import type { PlanRequest, PlanWorld, Trip } from '#lib/planner/types.ts';
import type { HorizonAt } from '#lib/regions/horizon.ts';

// An invented region with invented destinations, used only to test the planner. None of these places exist.
// The points sit in open country south-west of Bengaluru only so that the sky's timings are realistic.

const HOUR = 3_600_000;
const checked = { method: 'phoned', checkedOn: '2026-12-20' } as const;
const unknown = { value: null } as const;

export const ORIGIN = { id: 'invented-origin', name: 'Invented Origin', at: { lat: 12.97, lon: 77.59 }, osm: 'node/1', group: 'invented' };

export const region: Region = {
	id: 'invented-region',
	name: 'Invented Region',
	state: 'Nowhere',
	reference: { lat: 12.97, lon: 77.59 },
	timezone: 'Asia/Kolkata',
	mapBox: { west: 76, south: 11.5, east: 79, north: 14.5 },
	zones: [{ id: 'quick', fromMinutes: 0, toMinutes: null }],
	modes: ['car', 'two-wheeler'],
	origins: [ORIGIN],
	data: []
};

/** A published, fully checked destination that does not exist. Every fact is confirmed unless changed. */
export function invented(id: string, change: Partial<PublishedDestination> = {}): PublishedDestination {
	return {
		id,
		name: `Invented ${id} (test)`,
		at: { lat: 12.6, lon: 77.4 },
		pin: 'exact',
		regionId: region.id,
		kind: 'camp',
		about: unknown,
		status: 'published',
		visitorsWelcome: 'private-accepts-bookings',
		nightAccess: { value: 'open', ...checked },
		recheckBy: '2027-06-01',
		secondReview: '2026-12-21',
		hours: unknown,
		closedMonths: { value: [], ...checked },
		openSky: { value: true, ...checked },
		road: { value: 'paved', ...checked },
		parking: { value: 'on-site', ...checked },
		toilets: { value: true, ...checked },
		food: { value: true, ...checked },
		water: { value: true, ...checked },
		stay: { value: false, ...checked },
		phoneSignal: { value: 'patchy', ...checked },
		safetyNotes: { value: [], ...checked },
		afterDarkWarning: unknown,
		horizonNotes: { value: 'Nothing blocks the view.', method: 'visited', checkedOn: '2026-12-20' },
		skySeen: unknown,
		reports: [],
		skyGlow: null,
		drive: null,
		...change
	};
}

/** A trip with a route worked out, as a travel file holds it. */
type Routed = Trip & { km: number; cityKm: number };
export const trip = (minutes: number, change: Partial<Routed> = {}): Routed => ({ minutes, km: minutes, cityKm: 10, warnings: [], closures: [], ...change });

/** The atlas's reading, in mcd per square metre of town light. */
export const atlas = (brightness: number, change: DarknessAt['change'] = null, second: number | null = null): DarknessAt => ({
	brightness,
	timesNatural: brightness / NATURAL_SKY,
	band: glowBand(brightness),
	second,
	change
});

export const flat = (height = 0): HorizonAt => ({
	groundM: 900,
	degrees: Array.from({ length: 360 }, () => height),
	highest: { degrees: height, toward: 0, km: 1 },
	lookedKm: 50
});

/** Hourly weather for one night, from 5:30 pm India time. `change` receives the hour, 0 for 5:30 pm. */
export function weather(date: string, change: (hour: number) => Partial<HourWeather> = () => ({})): HourWeather[] {
	const start = nightSpan(date).start.getTime() + 5.5 * HOUR;
	return Array.from({ length: 14 }, (_, i) => ({
		time: new Date(start + i * HOUR).toISOString(),
		cloudPct: 5,
		rainChancePct: 0,
		haze: 0.2,
		pm25: 20,
		...change(i)
	}));
}

/** Noon in India on this date. */
export const noon = (date: string) => nightSpan(date).start;

/** A world of these destinations, each 60 minutes away by car, with dark skies, flat land and clear forecasts. */
export function world(destinations: PublishedDestination[], nights: string[], fetchedAt: Date): PlanWorld {
	return {
		region,
		destinations,
		trips: { [ORIGIN.id]: Object.fromEntries(destinations.map(({ id }) => [id, { car: trip(60), 'two-wheeler': trip(75) }])) },
		darkness: Object.fromEntries(destinations.map(({ id }) => [id, atlas(0.02)])),
		horizons: Object.fromEntries(destinations.map(({ id }) => [id, flat()])),
		forecasts: Object.fromEntries(destinations.map(({ id }) => [id, { fetchedAt, hours: nights.flatMap((date) => weather(date)) }])),
		clearNights: { data: { '12,77': [Array.from({ length: 24 }, () => 62), Array.from({ length: 24 }, () => 70)] } },
		showers: meteorShowers
	};
}

export function request(from: string, to = from, change: Partial<PlanRequest> = {}): PlanRequest {
	return {
		regionId: region.id,
		originId: ORIGIN.id,
		mode: 'car',
		timeline: { from, to },
		maxMinutes: 240,
		goal: 'any',
		overnight: 'either',
		now: noon(from),
		...change
	};
}
