import { AstroTime, Body, Equator, HelioVector, KM_PER_AU, RotateVector, RotationAxis, Rotation_EQJ_HOR, Vector } from 'astronomy-engine';
import type { BodyName, GeoPoint } from '../core/contracts.ts';
import { observerAt } from './engine.ts';

type Triple = [number, number, number];
export type GlobeName = Exclude<BodyName, 'Sun'>;

/** How a world is turned as you look at it. Screen directions: right, up, and out towards you. */
export type Globe = {
	/** Where the world's own axes point on screen: longitude 0 on its equator, 90° east of that, and its north pole. */
	axes: [Triple, Triple, Triple];
	/** Direction of the Sun from it. */
	sun: Triple;
	distanceKm: number;
	/** How long its light takes to reach us. */
	lightSeconds: number;
};

const RAD = Math.PI / 180;
const KM_PER_LIGHT_SECOND = 299_792.458;
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Triple): Triple => {
	const size = Math.hypot(...a);
	return [a[0] / size, a[1] / size, a[2] / size];
};
const add = (a: Triple, x: number, b: Triple, y: number): Triple => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];

/** A world as it looks from one place and moment: the right side facing us, lit from the right direction, with the sky overhead at the top. */
export function globe(body: GlobeName, at: GeoPoint, time: Date): Globe {
	const when = new AstroTime(time);
	const observer = observerAt(at);
	const toSky = Rotation_EQJ_HOR(when, observer);
	const local = ([x, y, z]: Triple): Triple => {
		const turned = RotateVector(toSky, new Vector(x, y, z, when));
		return [turned.x, turned.y, turned.z];
	};

	const there = Equator(Body[body], when, observer, false, true).vec;
	const distanceKm = Math.hypot(there.x, there.y, there.z) * KM_PER_AU;
	const lightSeconds = distanceKm / KM_PER_LIGHT_SECOND;
	// We see it as it was when the light left, which matters for worlds that spin fast.
	const then = new AstroTime(new Date(time.getTime() - lightSeconds * 1000));

	const axis = RotationAxis(Body[body], then);
	const north: Triple = [axis.north.x, axis.north.y, axis.north.z];
	const node = unit(cross([0, 0, 1], north));
	const spin = axis.spin * RAD;
	const zero = add(node, Math.cos(spin), cross(north, node), Math.sin(spin));
	const fromSun = HelioVector(Body[body], then);

	const ahead = unit(local([there.x, there.y, there.z]));
	const right = unit(cross(ahead, [0, 0, 1]));
	const up = cross(right, ahead);
	const onScreen = (direction: Triple): Triple => {
		const d = local(direction);
		return [dot(d, right), dot(d, up), -dot(d, ahead)];
	};
	return {
		axes: [onScreen(zero), onScreen(cross(north, zero)), onScreen(north)],
		sun: onScreen(unit([-fromSun.x, -fromSun.y, -fromSun.z])),
		distanceKm,
		lightSeconds
	};
}

/** The point on a world that lies straight under a direction, in degrees. Longitude grows towards the east. */
export function pointUnder({ axes }: Pick<Globe, 'axes'>, direction: Triple) {
	const [x, y, z] = axes.map((axis) => dot(axis, direction)) as Triple;
	return { lat: Math.asin(Math.max(-1, Math.min(1, z))) / RAD, lon: Math.atan2(y, x) / RAD };
}
export const TOWARDS_US: Triple = [0, 0, 1];
