import { AstroTime, RotateVector, Rotation_EQJ_HOR, Vector } from 'astronomy-engine';
import type { GeoPoint } from '../core/contracts.ts';
import { observerAt } from './engine.ts';

export type Direction = { altitude: number; azimuth: number };
const RAD = Math.PI / 180;

/**
 * Where fixed stars appear for one place and moment.
 * Takes catalogue coordinates in degrees for the year-2000 reference. The turn is worked out once,
 * so placing hundreds of stars stays fast enough to follow a slider.
 */
export function starPlacer(at: GeoPoint, time: Date): (ra: number, dec: number) => Direction {
	const when = new AstroTime(time);
	const turn = Rotation_EQJ_HOR(when, observerAt(at));
	return (ra, dec) => {
		const flat = Math.cos(dec * RAD);
		const star = new Vector(flat * Math.cos(ra * RAD), flat * Math.sin(ra * RAD), Math.sin(dec * RAD), when);
		const { x: north, y: west, z: up } = RotateVector(turn, star);
		return {
			altitude: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
			azimuth: (Math.atan2(-west, north) / RAD + 360) % 360
		};
	};
}

/**
 * The same turn as nine numbers, for drawing the whole sky at once. Rows are north, west and up.
 * Columns are the year-2000 sky's own x, y and z.
 */
export function skyTurn(at: GeoPoint, time: Date): number[] {
	const when = new AstroTime(time);
	const turn = Rotation_EQJ_HOR(when, observerAt(at));
	const columns = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([x, y, z]) => RotateVector(turn, new Vector(x!, y!, z!, when)));
	return [...columns.map(({ x }) => x), ...columns.map(({ y }) => y), ...columns.map(({ z }) => z)];
}
