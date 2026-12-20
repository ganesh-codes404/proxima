import rings from '#content/art/saturn-rings.webp';
import type { World } from '../closer/worlds.ts';
import type { Globe } from '../sky/globe.ts';
import { EVERYWHERE, open, picture, program } from './gl.ts';
import { axesOf, GLOBE } from './globe-gl.ts';

const CLOSE = `${GLOBE}
uniform vec2 size; // in real pixels
uniform vec2 centre;
uniform float exposure;
in vec2 at;
out vec4 result;
void main() {
	vec2 px = (at * .5 + .5) * size;
	vec4 c = world((px - centre) / sizePx);
	c.rgb = pow(1. - exp(-c.rgb * exposure), vec3(1. / 2.2));
	// The night side melts into whatever is behind, instead of looking cut off.
	result = vec4(c.rgb * c.a, c.a * smoothstep(0., .12, max(c.r, max(c.g, c.b))));
}`;

type Triple = [number, number, number];
/** Turns the whole scene, Sun included, as if you had flown around it. */
function around(v: Triple, yaw: number, pitch: number): Triple {
	const [x, z] = [v[0] * Math.cos(yaw) + v[2] * Math.sin(yaw), -v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw)];
	return [x, v[1] * Math.cos(pitch) - z * Math.sin(pitch), v[1] * Math.sin(pitch) + z * Math.cos(pitch)];
}

export type Pose = {
	globe: Globe;
	/** CSS pixels, from the bottom left. */
	x: number;
	y: number;
	radius: number;
	/** Radians: where you have flown to, and how far the world has spun since. */
	yaw?: number;
	pitch?: number;
	spin?: number;
};
export type WorldDrawing = { draw(pose: Pose, width: number, height: number, density: number): void; close(): void };

/** Draws one world up close. Returns null if the device cannot. */
export function worldDrawing(canvas: HTMLCanvasElement, world: World, changed: () => void, small = false): WorldDrawing | null {
	const gl = open(canvas);
	if (!gl) return null;
	let close: ReturnType<typeof program>;
	try {
		close = program(gl, EVERYWHERE, CLOSE);
	} catch (problem) {
		console.warn('Cosmos cannot draw this world here', problem);
		return null;
	}
	let closed = false;
	let ready = false;
	const nothing = gl.createVertexArray();
	void Promise.all([
		picture(gl, (small && world.smallSkin) || world.skin, 0),
		world.slopes && !small ? picture(gl, world.slopes, 1) : null,
		world.ringed ? picture(gl, rings, 2, { wrap: false }) : null
	]).then(
		() => {
			if (closed) return;
			ready = true;
			changed();
		},
		(problem) => console.warn('A world did not load', problem)
	);
	return {
		draw({ globe, x, y, radius, yaw = 0, pitch = 0, spin = 0 }, width, height, density) {
			if (closed || gl.isContextLost()) return;
			const [w, h] = [Math.round(width * density), Math.round(height * density)];
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			gl.viewport(0, 0, w, h);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (!ready) return;
			const [zero, ninety, north] = globe.axes;
			const [c, s] = [Math.cos(spin), Math.sin(spin)];
			const spun = [zero.map((v, i) => v * c - ninety[i]! * s), ninety.map((v, i) => v * c + zero[i]! * s), north] as [Triple, Triple, Triple];
			close.use();
			gl.bindVertexArray(nothing);
			close.matrix('axes', axesOf({ axes: spun.map((axis) => around(axis, yaw, pitch)) as [Triple, Triple, Triple] }));
			close.set.sun?.(...around(globe.sun, yaw, pitch));
			close.set.size?.(w, h);
			close.set.centre?.(x * density, y * density);
			close.set.sizePx?.(radius * density);
			close.set.squash?.(world.squash);
			close.set.relief?.(world.slopes ? (small ? 0.0001 : 1.5) : 0);
			close.set.ringed?.(world.ringed ? 1 : 0);
			close.set.ashen?.(world.id === 'moon' ? 0.012 : 0);
			close.set.exposure?.(world.exposure);
			close.set.skin?.(0);
			close.set.slopes?.(small ? 0 : 1);
			close.set.rings?.(2);
			const across = small && world.smallSkin ? 1024 : world.slopes ? 4096 : 2048;
			close.set.texels?.(across, across / 2);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		close() {
			closed = true;
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
	};
}
