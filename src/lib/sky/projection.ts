import type { Direction } from './stars.ts';

const RAD = Math.PI / 180;

/** A view of the sky: which way it faces, and how it fits the screen. */
export type View = {
	facing: number; // azimuth at the centre, degrees
	tilt: number; // altitude at the centre, degrees
	scale: number; // pixels per unit
	x: number; // where the centre sits on screen
	y: number;
};

/**
 * Puts a direction in the sky onto the screen. This projection keeps the shapes of star patterns
 * true, even near the edges. Returns null for directions behind the viewer.
 */
export function project({ altitude, azimuth }: Direction, view: View): { x: number; y: number } | null {
	const turn = (azimuth - view.facing) * RAD;
	const [sinA, cosA] = [Math.sin(altitude * RAD), Math.cos(altitude * RAD)];
	const [sinT, cosT] = [Math.sin(view.tilt * RAD), Math.cos(view.tilt * RAD)];
	const ahead = sinT * sinA + cosT * cosA * Math.cos(turn);
	if (ahead < -0.5) return null;
	const k = (2 / (1 + ahead)) * view.scale;
	return {
		x: view.x + k * cosA * Math.sin(turn),
		y: view.y - k * (cosT * sinA - sinT * cosA * Math.cos(turn))
	};
}

/** Screen angle from one object towards another, in degrees clockwise from the right. */
export function angleTowards(from: Direction, to: Direction, view: View): number {
	// A tiny step along the shortest path across the sky gives the true direction at `from`,
	// even when `to` is below the horizon or behind the viewer.
	const a = unit(from);
	const b = unit(to);
	const step = a.map((value, i) => value + 0.001 * (b[i]! - value)) as [number, number, number];
	const p = project(from, view);
	const q = project(direction(step), view);
	return p && q ? Math.atan2(q.y - p.y, q.x - p.x) / RAD : 0;
}

const unit = ({ altitude, azimuth }: Direction): [number, number, number] => [
	Math.cos(altitude * RAD) * Math.cos(azimuth * RAD),
	Math.cos(altitude * RAD) * Math.sin(azimuth * RAD),
	Math.sin(altitude * RAD)
];
const direction = ([n, e, up]: [number, number, number]): Direction => ({
	altitude: Math.atan2(up, Math.hypot(n, e)) / RAD,
	azimuth: (Math.atan2(e, n) / RAD + 360) % 360
});

/** The direction a given angle away from `from`, setting off at `bearing` degrees clockwise from straight up. */
export function awayFrom(from: Direction, bearing: number, degrees: number): Direction {
	const [n, e, up] = unit(from);
	const ahead = unit({ altitude: from.altitude + 90, azimuth: from.azimuth });
	const side: [number, number, number] = [-Math.sin(from.azimuth * RAD), Math.cos(from.azimuth * RAD), 0];
	const [c, s, cb, sb] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD), Math.cos(bearing * RAD), Math.sin(bearing * RAD)];
	const [a, b, d] = [n, e, up].map((value, i) => value * c + (ahead[i]! * cb + side[i]! * sb) * s) as [number, number, number];
	return direction([a, b, d]);
}
