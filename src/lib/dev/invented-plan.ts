import type { HourWeather, Mode, PublishedDestination, Region } from '../core/contracts.ts';
import { kmBetween } from '../core/location.ts';
import { addDays, indiaDate } from '../core/night.ts';
import { glowBand, NATURAL_SKY } from '../map/glow.ts';
import type { RegionFiles } from '../regions/files.ts';
import type { HorizonAt } from '../regions/horizon.ts';
import { encodeLine, ROUTE_PRECISION, type TripRecord } from '../regions/travel.ts';
import type { Forecasts } from '../weather/destinations.ts';

// Invented places for checking the Plan screen while developing, before any real place is published. None of them
// exist, and their trips, darkness, hills and weather are invented too. Only /dev/plan loads this file, through a
// path the build never follows, so none of it reaches the finished site (src/routes/dev/plan).

type Spot = { id: string; name: string; lat: number; lon: number; brightness: number; hills: number; stay: boolean; known: boolean };

const SPOTS: Spot[] = [
	{ id: 'invented-north-hill', name: 'Invented North Hill (not a real place)', lat: 13.36, lon: 77.69, brightness: 0.4, hills: 2, stay: false, known: true },
	{ id: 'invented-lake-camp', name: 'Invented Lake Camp (not a real place)', lat: 12.66, lon: 77.33, brightness: 0.25, hills: 4, stay: false, known: true },
	{ id: 'invented-east-farm', name: 'Invented East Farm (not a real place)', lat: 12.93, lon: 78.08, brightness: 0.09, hills: 1, stay: true, known: false },
	{ id: 'invented-ridge-stay', name: 'Invented Ridge Stay (not a real place)', lat: 13.7, lon: 76.72, brightness: 0.03, hills: 6, stay: true, known: true },
	{ id: 'invented-river-camp', name: 'Invented River Camp (not a real place)', lat: 12.29, lon: 77.12, brightness: 0.05, hills: 3, stay: false, known: true },
	{ id: 'invented-far-valley', name: 'Invented Far Valley (not a real place)', lat: 11.93, lon: 76.2, brightness: 0.015, hills: 8, stay: true, known: true },
	{ id: 'invented-town-edge', name: 'Invented Town Edge (not a real place)', lat: 13.1, lon: 77.42, brightness: 1.6, hills: 0, stay: false, known: true }
];

const unknown = { value: null } as const;

/** Checked a week before today, so the invented places never fall due for a check. */
export function inventedPlaces(regionId: string, today: Date): PublishedDestination[] {
	const checkedOn = addDays(indiaDate(today), -7);
	const checked = { method: 'phoned', checkedOn } as const;
	return SPOTS.map(({ id, name, lat, lon, stay, known }) => ({
		id,
		name,
		at: { lat, lon },
		pin: 'exact',
		regionId,
		kind: 'camp',
		about: { value: 'An invented place, for checking the screen. It does not exist.', ...checked },
		status: 'published',
		visitorsWelcome: 'private-accepts-bookings',
		nightAccess: { value: stay ? 'stay-required' : 'open', ...checked },
		recheckBy: addDays(checkedOn, 150),
		secondReview: addDays(checkedOn, 1),
		hours: unknown,
		closedMonths: { value: [], ...checked },
		openSky: { value: true, ...checked },
		road: known ? { value: 'paved', ...checked } : unknown,
		parking: known ? { value: 'on-site', ...checked } : unknown,
		toilets: { value: true, ...checked },
		food: { value: stay, ...checked },
		water: { value: true, ...checked },
		stay: { value: stay, ...checked },
		phoneSignal: { value: 'patchy', ...checked },
		safetyNotes: { value: [], ...checked },
		afterDarkWarning: unknown,
		horizonNotes: unknown,
		skySeen: unknown,
		reports: [],
		skyGlow: null,
		drive: null
	}));
}

/** Invented trips: 1.3 times the straight line, at an invented average speed, along a straight route. */
function trip(from: { lat: number; lon: number }, spot: Spot, mode: Mode): TripRecord {
	const km = Math.round(kmBetween(from, spot) * 1.3);
	const speed = mode === 'car' ? 48 : 40;
	return {
		minutes: Math.max(10, Math.round((km / speed) * 60)),
		km,
		cityKm: Math.min(km, 14),
		warnings: spot.known ? [] : ['the last 2 km are a farm track (invented)'],
		closures: [],
		route: encodeLine([from, { lat: (from.lat + spot.lat) / 2 + 0.03, lon: (from.lon + spot.lon) / 2 }, spot], ROUTE_PRECISION)
	};
}

const hills = (height: number): HorizonAt => ({
	groundM: 900,
	degrees: Array.from({ length: 360 }, (_, i) => Math.max(0, height * Math.cos(((i - 200) * Math.PI) / 180))),
	highest: { degrees: height, toward: 200, km: 4 },
	lookedKm: 120
});

/** The region's real files, with the invented places added to each. */
export function inventedFiles(real: RegionFiles, region: Region): RegionFiles {
	return {
		...real,
		async travel(group) {
			const file = await real.travel(group);
			const origins = region.origins.filter((origin) => origin.group === group);
			const destinations = Object.fromEntries(
				origins.map(({ id, at }) => [id, Object.fromEntries(SPOTS.map((spot) => [spot.id, { car: trip(at, spot, 'car'), 'two-wheeler': trip(at, spot, 'two-wheeler') }]))])
			);
			return { ...file, destinations };
		},
		async darkness() {
			const file = await real.darkness();
			const destinations = Object.fromEntries(
				SPOTS.map(({ id, brightness }) => [id, { brightness, timesNatural: brightness / NATURAL_SKY, band: glowBand(brightness), change: null }])
			);
			return { ...file, destinations };
		},
		async horizon() {
			const file = await real.horizon();
			return { ...file, destinations: Object.fromEntries(SPOTS.map(({ id, hills: height }) => [id, hills(height)])) };
		}
	};
}

/** Invented hourly weather for 9 days: clearer at some places than others. One place has no forecast, to show that case. */
export function inventedForecasts(now: Date): Forecasts {
	const hour = 3_600_000;
	const start = Math.floor(now.getTime() / hour) * hour;
	const found: Forecasts = { forecasts: {}, missing: { 'invented-far-valley': 'unavailable' } };
	SPOTS.forEach(({ id }, n) => {
		if (id in found.missing) return;
		const hours: HourWeather[] = Array.from({ length: 216 }, (_, i) => ({
			time: new Date(start + i * hour).toISOString(),
			cloudPct: Math.round(Math.max(0, Math.min(100, 30 + 45 * Math.sin((i + n * 17) / 9) + 20 * Math.sin((i * 7 + n) / 5)))),
			rainChancePct: Math.max(0, Math.round(20 * Math.sin((i + n * 5) / 13))),
			haze: 0.25,
			pm25: 30
		}));
		found.forecasts[id] = { fetchedAt: new Date(start), hours };
	});
	return found;
}
