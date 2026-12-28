import type { GeoPoint, Mode } from '../core/contracts.ts';

// "Check live traffic": the person's own maps app, with directions to the destination from wherever they are. The
// links carry only the destination, a published place. Never the starting neighbourhood or the person's position.
//
// Google Maps URLs, the Directions action: https://developers.google.com/maps/documentation/urls/get-started
// "two-wheeler" is one of its travel modes, where Google supports it, as in India. Without an origin it starts
// from the device's location. It opens the Google Maps app where installed, otherwise a browser.
//
// Apple's unified Maps URLs: https://developer.apple.com/documentation/mapkit/unified-map-urls
// Its modes are driving, walking, transit and cycling, so a two-wheeler trip asks for driving directions.

export type TrafficLinks = { google: string; apple: string | null };

const degrees = (value: number) => String(Math.round(value * 1e5) / 1e5);

export function trafficLinks({ lat, lon }: GeoPoint, mode: Mode, onApple: boolean): TrafficLinks {
	const travelmode = mode === 'car' ? 'driving' : 'two-wheeler';
	const at = `${degrees(lat)},${degrees(lon)}`;
	return {
		google: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(at)}&travelmode=${travelmode}`,
		apple: onApple ? `https://maps.apple.com/directions?destination=${at}&mode=driving` : null
	};
}

/** iPhones, iPads and Macs, where Apple Maps is the maps app that comes with the device. */
export const onAppleDevice = (userAgent: string) => /iPhone|iPad|iPod|Macintosh/.test(userAgent);
