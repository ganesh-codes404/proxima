import milkyWay from '#content/art/milky-way.webp';
import milkyWayFine from '#content/art/milky-way-8k.webp';
import moonSkin from '#content/art/moon-small.webp';
import starFile from '#content/art/stars.bin?url';
import type { Globe } from '../sky/globe.ts';
import type { View } from '../sky/projection.ts';
import { EVERYWHERE, open, picture, program, type Program } from './gl.ts';
import { axesOf, GLOBE } from './globe-gl.ts';

type Direction = { altitude: number; azimuth: number };
export type Light = Direction & { colour: [number, number, number]; magnitude: number };
export type SkyScene = {
	view: View;
	/** CSS pixels. */
	width: number;
	height: number;
	/** How the year-2000 sky is turned over this place now. See skyTurn(). */
	turn: number[];
	sun: Direction;
	moon: (Direction & { lit: number; globe: Globe; radius: number }) | null;
	planets: Light[];
	/** 0 far from any town, 1 in a bright city street. */
	city: number;
	/** 0 to 1. */
	cloud: number;
	haze: number;
	/** Seconds, for twinkling and drifting. */
	clock: number;
};

const RAD = Math.PI / 180;

// Screen to sky and back, in directions north, west and up. Matches project() in projection.ts.
const VIEW = `
uniform mat3 turn;
uniform mat3 look; // rows: right, up and ahead
uniform vec2 size;
uniform vec2 centre;
uniform float scale;
uniform float city;
uniform float dusk;
uniform vec3 sunAt;
uniform vec3 moonAt;
uniform float moonLit;
uniform float haze;
uniform float clock;
const float PI = 3.14159265;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 skyward(vec2 at) {
	vec2 px = vec2(at.x * .5 + .5, .5 - at.y * .5) * size;
	vec2 p = vec2(px.x - centre.x, centre.y - px.y) / (2. * scale);
	float r = dot(p, p);
	return normalize(vec3(2. * p, 1. - r) * look);
}
// How much of the faint sky survives twilight, moonlight, haze and town lights.
float darkness() {
	float moonUp = moonLit * smoothstep(-.05, .35, moonAt.z);
	return pow(1. - dusk, 3.) * (1. - .62 * moonUp) * pow(1. - city, 1.6) * (1. - .6 * smoothstep(.3, 1.4, haze));
}`;

const SKY = `${VIEW}
uniform sampler2D band;
uniform float bandReady;
in vec2 at;
out vec4 result;
void main() {
	vec3 d = skyward(at);
	float alt = asin(clamp(d.z, -1., 1.));
	float low = exp(-max(alt, 0.) * 4.5);

	// The faint glow a dark sky has of its own, greener and brighter near the ground.
	vec3 light = vec3(.0016, .0024, .0062) + vec3(.0045, .0095, .0135) * low + vec3(.002, .006, .004) * exp(-max(alt, 0.) * 11.);

	// The Milky Way, from NASA's map of 1.7 billion stars.
	vec3 e = d * turn; // back to the year-2000 sky
	vec2 uv = vec2(fract(.5 - atan(e.y, e.x) / (2. * PI)), .5 - asin(clamp(e.z, -1., 1.)) / PI);
	// The 4K map or the 8K one: each blur step down halves the size, so the 8K takes one more for the same glow.
	float shift = log2(max(float(textureSize(band, 0).y), 2048.) / 2048.);
	vec3 soft = textureLod(band, uv, 4. + shift).rgb;
	soft *= soft;
	// Fine detail where the band is bright, as fine as each screen pixel can show. Elsewhere the map is mostly
	// speckle, so it is smoothed. The steps between pixels skip the seam where the map's two edges meet.
	vec2 across = dFdx(uv), down = dFdy(uv);
	across.x -= round(across.x);
	down.x -= round(down.x);
	vec3 far = mix(textureLod(band, uv, 3. + shift).rgb, textureGrad(band, uv, across, down).rgb, smoothstep(.02, .09, dot(soft, vec3(.34))));
	far *= far;
	float grey = dot(far, vec3(.3, .55, .15));
	far = mix(vec3(grey), far, 1.38);
	far = max(far - .016, 0.) * 1.22 + soft * soft * vec3(.5, .55, .9);
	float air = exp(-.16 / (max(d.z, 0.) + .09)); // thick air near the ground dims everything
	light += far * air * darkness() * bandReady * 1.1;

	// Twilight, strongest towards the Sun.
	vec2 flatSun = normalize(sunAt.xy + 1e-5), flatHere = normalize(d.xy + 1e-5);
	float towards = .5 + .5 * dot(flatSun, flatHere);
	float deep = dusk * dusk;
	light += deep * mix(vec3(.018, .045, .15), vec3(.05, .09, .2), low);
	light += dusk * vec3(.85, .3, .1) * pow(towards, 5.) * exp(-max(alt, 0.) * 9.) * .75;
	light += dusk * vec3(.42, .13, .22) * pow(towards, 2.5) * exp(-max(alt, 0.) * 4.2) * .35;

	// Moonlight in the air.
	float away = acos(clamp(dot(d, moonAt), -1., 1.));
	float up = smoothstep(-.03, .12, moonAt.z) * moonLit;
	light += up * vec3(.62, .74, 1.) * (.2 * exp(-away * 22.) + .05 * exp(-away * 5.) + .0075);

	// Street light scattered back down by dust.
	light += city * (vec3(.17, .098, .054) * exp(-max(alt, 0.) * 3.6) + vec3(.022, .019, .024));
	light += haze * .02 * low * vec3(1., .85, .7) * (city + up);

	light = 1. - exp(-light * 3.1);
	light = pow(light, vec3(1. / 2.2));
	light += (hash(at * size + fract(clock)) - .5) / 180.; // hides banding
	result = vec4(light, 1.);
}`;

const STARS = `${VIEW}
layout(location = 0) in vec4 star; // right ascension, declination, magnitude, colour. Or, for planets, a direction in the sky.
layout(location = 1) in vec4 own; // for planets: their colour, and 1
uniform float density;
uniform float faintest;
uniform float wide; // of the view, compared with the everyday one
out vec4 tint;
out float core;
vec3 warmth(float bv) {
	return bv < .0 ? mix(vec3(.62, .74, 1.), vec3(.74, .84, 1.), (bv + .4) / .4)
		: bv < .6 ? mix(vec3(.74, .84, 1.), vec3(1., .97, .92), bv / .6)
		: bv < 1.2 ? mix(vec3(1., .97, .92), vec3(1., .83, .62), (bv - .6) / .6)
		: mix(vec3(1., .83, .62), vec3(1., .64, .4), min((bv - 1.2) / .6, 1.));
}
void main() {
	vec3 d;
	vec3 colour;
	if (own.a > 0.) { d = star.xyz; colour = own.rgb; }
	else {
		d = turn * vec3(cos(star.y) * cos(star.x), cos(star.y) * sin(star.x), sin(star.y));
		colour = warmth(star.w);
	}
	float magnitude = own.a > 0. ? star.w : star.z;
	vec3 v = look * d;
	float show = smoothstep(faintest + .25, faintest - .5, magnitude) * smoothstep(-.005, .02, d.z);
	if (v.z < -.5 || show <= 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
	vec2 p = v.xy * 2. * scale / (1. + v.z);
	vec2 px = vec2(centre.x + p.x, centre.y - p.y) / size;
	gl_Position = vec4(px.x * 2. - 1., 1. - px.y * 2., 0., 1.);

	float power = pow(2.512, -magnitude * .62);
	float thick = 1. / (d.z + .12);
	// Air makes stars twinkle, more so when they are low. Planets hold steady.
	float seed = fract(sin(dot(star.xy, vec2(12.99, 78.23))) * 43758.5);
	float shake = own.a > 0. ? 0. : sin(clock * (3. + 5. * seed) + seed * 40.) * sin(clock * (1.7 + 3. * seed) + seed * 9.);
	show *= 1. + shake * min(.07 * thick, .42);
	float far = exp(-.1 * thick);
	core = (.62 + .95 * pow(power, .55)) * mix(1., min(wide, 2.2), .5) * density;
	float reach = core * (4.5 + 7. * smoothstep(2.2, -1.5, magnitude));
	gl_PointSize = max(2., reach * 2.);
	core /= max(1., reach);
	tint = vec4(colour * mix(vec3(1.), vec3(1., .8, .62), (1. - far) * .6), show * far * min(1., .3 + .95 * pow(power, .5)));
}`;
const STAR_LIGHT = `
in vec4 tint;
in float core;
out vec4 result;
void main() {
	float r = length(gl_PointCoord * 2. - 1.);
	if (r > 1.) discard;
	float point = exp(-pow(r / core, 2.) * .9);
	float halo = .16 * pow(1. - r, 3.) * smoothstep(.25, 1., tint.a);
	vec3 light = mix(tint.rgb, vec3(1.), point * .55) * (point + halo) * tint.a;
	result = vec4(light, 0.); // added to what is behind
}`;

// The town's own lights along the ground. They go out one street at a time.
const LAMPS = `${VIEW}
uniform float density;
out vec4 tint;
out float core;
float r(float n) { return fract(sin(n * 91.345 + 7.1) * 47453.5453); }
void main() {
	float id = float(gl_VertexID);
	float block = floor(r(id) * 70.);
	float azimuth = (block + pow(r(id + .3), 2.) * 1.4) / 70. * 2. * PI;
	float alt = .004 + .07 * pow(r(id + .6), 3.) * (.35 + r(block));
	vec3 d = vec3(cos(alt) * cos(azimuth), -cos(alt) * sin(azimuth), sin(alt));
	vec3 v = look * d;
	float on = smoothstep(0., .05, city - .12 - .72 * r(block + .77) - .08 * r(id + .9));
	if (v.z < -.3 || on <= 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
	vec2 p = v.xy * 2. * scale / (1. + v.z);
	vec2 px = vec2(centre.x + p.x, centre.y - p.y) / size;
	gl_Position = vec4(px.x * 2. - 1., 1. - px.y * 2., 0., 1.);
	gl_PointSize = (5. + 7. * r(id + .5)) * density;
	core = .2;
	tint = vec4(mix(vec3(1., .62, .28), vec3(1., .9, .78), step(.55, r(id + .4))), on * (.45 + .5 * r(id + .2)));
}`;

const MOON = `
uniform vec2 size;
uniform vec2 spot;
uniform float radius;
out vec2 at;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
	at = corner * 1.1;
	vec2 px = (spot + vec2(at.x, -at.y) * radius) / size;
	gl_Position = vec4(px.x * 2. - 1., 1. - px.y * 2., 0., 1.);
}`;
const MOON_LIGHT = `${GLOBE}
uniform float dim;
in vec2 at;
out vec4 result;
void main() {
	vec4 c = world(at);
	c.rgb = pow(1. - exp(-c.rgb * 2.4), vec3(1. / 2.2)) * dim;
	result = vec4(c.rgb * c.a, c.a);
}`;

// Cloud as it would hang overhead. The amount follows the forecast. The shapes are made up.
const CLOUD = `${VIEW}
uniform float cloud;
in vec2 at;
out vec4 result;
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3. - 2. * f);
	return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float puff(vec2 p) {
	float sum = 0., part = .5;
	for (int i = 0; i < 5; i++) { sum += part * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; part *= .5; }
	return sum;
}
void main() {
	vec3 d = skyward(at);
	if (d.z < -.02) { result = vec4(0.); return; }
	vec2 p = d.xy / (max(d.z, 0.) + .16) * 1.5 + vec2(clock * .006, clock * .003);
	float shape = puff(p + .8 * puff(p * .7 + 11.));
	float edge = mix(.74, .1, pow(cloud, .9));
	float thick = smoothstep(edge, edge + .24, shape);
	float up = smoothstep(-.03, .2, moonAt.z) * moonLit;
	float away = acos(clamp(dot(d, moonAt), -1., 1.));
	// Thin edges let light through and folds stay dark, so even a full cover has shape.
	float fold = smoothstep(.25, .75, puff(p * 1.7 + 4.));
	vec3 light = vec3(.006, .007, .01) + up * vec3(.5, .62, .85) * (.022 + .42 * exp(-away * 5.5)) * (1.5 - .9 * thick) * (.35 + 1.1 * fold)
		+ (city * vec3(.1, .062, .042) + dusk * vec3(.045, .055, .1)) * (.35 + 1.2 * fold);
	light = pow(1. - exp(-light * 2.4), vec3(1. / 2.2));
	float cover = thick * mix(.8, .97, cloud) * smoothstep(-.02, .05, d.z);
	result = vec4(light * cover, cover);
}`;

const rowsOf = ({ facing, tilt }: View): number[] => {
	const [sf, cf, st, ct] = [Math.sin(facing * RAD), Math.cos(facing * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)];
	return [-sf, -cf, 0, -st * cf, st * sf, ct, ct * cf, -ct * sf, st];
};
export const towards = ({ altitude, azimuth }: Direction): [number, number, number] => [
	Math.cos(altitude * RAD) * Math.cos(azimuth * RAD),
	-Math.cos(altitude * RAD) * Math.sin(azimuth * RAD),
	Math.sin(altitude * RAD)
];

export type SkyDrawing = { draw(scene: SkyScene): void; close(): void };

/** The 4K Milky Way holds this many of its pixels for each radian of sky. */
const BAND_PIXELS = 2048 / Math.PI;
/** Where this device's experience of the 8K Milky Way is kept: 'trying' while it goes onto the chip, 'failed' after. */
export const FINE_BAND_KEY = 'cosmos:sky-detail';

/**
 * Whether to try the 8K Milky Way here. On the chip it takes 170 MB, against 43 MB for the 4K. The 4K stays where
 * the chip is too small, where the device says it has little memory or wants to save data, and where a try failed
 * before, or never finished: the page was most likely closed by the phone for using too much memory.
 */
export function mayTryFineBand(gl: WebGL2RenderingContext, device: Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } } = navigator) {
	if ((gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) < 8192) return false;
	if (device.deviceMemory !== undefined && device.deviceMemory < 4) return false;
	if (device.connection?.saveData) return false;
	try {
		return localStorage.getItem(FINE_BAND_KEY) === null; // without a place to keep the guard, the 4K stays too
	} catch {
		return false;
	}
}

function keepFineBand(value: 'trying' | 'failed' | null) {
	try {
		if (value) localStorage.setItem(FINE_BAND_KEY, value);
		else localStorage.removeItem(FINE_BAND_KEY);
	} catch {
		// Nothing to keep it in.
	}
}

/** Draws the sky on the graphics chip. Returns null if the device cannot. `changed` is called as each picture arrives. */
export function skyDrawing(canvas: HTMLCanvasElement, changed: () => void): SkyDrawing | null {
	const gl = open(canvas);
	if (!gl) return null;
	let sky: Program, stars: Program, lamps: Program, moon: Program, clouds: Program;
	try {
		sky = program(gl, EVERYWHERE, SKY);
		stars = program(gl, STARS, STAR_LIGHT);
		lamps = program(gl, LAMPS, STAR_LIGHT);
		moon = program(gl, MOON, MOON_LIGHT);
		clouds = program(gl, EVERYWHERE, CLOUD);
	} catch (problem) {
		console.warn('Cosmos is drawing a simpler sky', problem);
		return null;
	}
	let closed = false;
	let bandReady = 0;
	let band: WebGLTexture | null = null;
	/** The 8K Milky Way: not wanted yet, not to be tried here, on its way, or drawn. */
	let fine: 'later' | 'never' | 'coming' | 'here' = 'later';
	let moonReady = false;
	let starCount = 0;
	const nothing = gl.createVertexArray();
	const starList = gl.createVertexArray();
	const planetList = gl.createVertexArray();
	const planetData = gl.createBuffer();
	gl.bindVertexArray(planetList);
	gl.bindBuffer(gl.ARRAY_BUFFER, planetData);
	gl.enableVertexAttribArray(0);
	gl.enableVertexAttribArray(1);
	gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
	gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

	const arrived = <T>(done: (made: T) => void) => (made: T) => {
		if (closed) return;
		done(made);
		changed();
	};
	const failed = (problem: unknown) => console.warn('Part of the sky did not load', problem);
	// Far from the sky's equator the map's pixels crowd together sideways, so they are read at a slant there.
	void picture(gl, milkyWay, 0, { angles: 4 }).then(
		arrived(({ texture }) => {
			band = texture;
			bandReady = 1;
		}),
		failed
	);

	// The 8K Milky Way replaces the 4K once the view shows more of the sky's detail than the 4K holds: the full
	// screen or zoomed in on a phone, most screens of twice the usual sharpness.
	const sharpen = () => {
		fine = 'coming';
		let decoding = false;
		void picture(gl, milkyWayFine, 0, {
			angles: 4,
			decoding() {
				if (closed) throw new Error('The sky was closed');
				keepFineBand('trying');
				decoding = true;
			}
		}).then(
			({ texture }) => {
				if (closed) return;
				gl.deleteTexture(band);
				band = texture;
				fine = 'here';
				changed();
				// Long enough to have been drawn with it: a phone that runs out of memory closes the page before.
				setTimeout(() => !closed && !gl.isContextLost() && keepFineBand(null), 3000);
			},
			(problem) => {
				if (closed) return;
				if (decoding) keepFineBand('failed'); // a file that did not arrive is tried again another time
				fine = 'never';
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, band);
				console.warn('Cosmos is keeping the smaller Milky Way', problem);
			}
		);
	};
	canvas.addEventListener('webglcontextlost', () => {
		if (!closed && fine !== 'later' && fine !== 'never') keepFineBand('failed');
	});
	void picture(gl, moonSkin, 1).then(arrived(() => (moonReady = true)), failed);
	void fetch(starFile)
		.then((response) => response.arrayBuffer())
		.then((file) => {
			if (closed) return;
			const bytes = new DataView(file);
			starCount = file.byteLength / 8;
			const rows = new Float32Array(starCount * 4);
			for (let i = 0; i < starCount; i++) {
				rows[i * 4] = (bytes.getUint16(i * 8, true) / 65535) * 2 * Math.PI;
				rows[i * 4 + 1] = (bytes.getInt16(i * 8 + 2, true) / 32767) * (Math.PI / 2);
				rows[i * 4 + 2] = bytes.getInt16(i * 8 + 4, true) / 1000;
				rows[i * 4 + 3] = bytes.getInt16(i * 8 + 6, true) / 1000;
			}
			gl.bindVertexArray(starList);
			gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ARRAY_BUFFER, rows, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
			changed();
		}, failed);

	return {
		draw(scene) {
			const { view, width, height } = scene;
			if (closed || gl.isContextLost() || width < 1 || height < 1) return;
			const density = Math.min(globalThis.devicePixelRatio || 1, 2);
			const [w, h] = [Math.round(width * density), Math.round(height * density)];
			if (fine === 'later' && bandReady && view.scale * density > BAND_PIXELS * 1.25) {
				if (mayTryFineBand(gl)) sharpen();
				else fine = 'never';
			}
			if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
			gl.viewport(0, 0, w, h);

			const dusk = Math.max(0, Math.min(1, (scene.sun.altitude + 18) / 17));
			const shared = (p: Program) => {
				p.use();
				p.matrix('turn', scene.turn);
				p.matrix('look', rowsOf(view));
				p.set.size?.(width, height);
				p.set.centre?.(view.x, view.y);
				p.set.scale?.(view.scale);
				p.set.city?.(scene.city);
				p.set.dusk?.(dusk);
				p.set.sunAt?.(...towards(scene.sun));
				p.set.moonAt?.(...(scene.moon ? towards(scene.moon) : ([0, 0, -1] as const)));
				p.set.moonLit?.(scene.moon?.lit ?? 0);
				p.set.haze?.(scene.haze);
				p.set.clock?.(scene.clock % 3600);
				p.set.density?.(density);
			};

			gl.disable(gl.BLEND);
			gl.bindVertexArray(nothing);
			shared(sky);
			sky.set.band?.(0);
			sky.set.bandReady?.(bandReady);
			gl.drawArrays(gl.TRIANGLES, 0, 3);

			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const moonlight = scene.moon && scene.moon.altitude > 0 ? scene.moon.lit : 0;
			const faintest = 6.6 - 3.1 * scene.city - 1.5 * moonlight * (1 - scene.city) - 6.5 * dusk - Math.min(1.2, Math.max(0, scene.haze - 0.3));
			shared(stars);
			stars.set.faintest?.(faintest);
			stars.set.wide?.(Math.max(1, view.scale / 400));
			if (starCount) {
				gl.bindVertexArray(starList);
				gl.vertexAttrib4f(1, 0, 0, 0, 0);
				gl.drawArrays(gl.POINTS, 0, starCount);
			}
			if (scene.planets.length) {
				gl.bindVertexArray(planetList);
				gl.bindBuffer(gl.ARRAY_BUFFER, planetData);
				const rows = scene.planets.flatMap((planet) => [...towards(planet), planet.magnitude, ...planet.colour, 1]);
				gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.DYNAMIC_DRAW);
				stars.set.faintest?.(faintest + 2);
				gl.drawArrays(gl.POINTS, 0, scene.planets.length);
			}
			gl.bindVertexArray(nothing);

			if (scene.moon && moonReady && scene.moon.altitude > -2) {
				const { globe, radius, lit, altitude } = scene.moon;
				const direction = towards(scene.moon);
				const rows = rowsOf(view);
				const [x, y, z] = [0, 3, 6].map((i) => rows[i]! * direction[0] + rows[i + 1]! * direction[1] + rows[i + 2]! * direction[2]) as [number, number, number];
				if (z > -0.5) {
					const k = (2 * view.scale) / (1 + z);
					moon.use();
					moon.set.size?.(width, height);
					moon.set.spot?.(view.x + k * x, view.y - k * y);
					moon.set.radius?.(radius);
					moon.set.skin?.(1);
					moon.set.slopes?.(1);
					moon.set.rings?.(1);
					moon.matrix('axes', axesOf(globe));
					moon.set.sun?.(...globe.sun);
					moon.set.squash?.(1);
					moon.set.relief?.(0.0001);
					moon.set.ringed?.(0);
					moon.set.ashen?.(0.05);
					moon.set.sizePx?.(radius * density);
					moon.set.texels?.(1024, 512);
					moon.set.dim?.(0.75 + 0.25 * Math.min(1, Math.max(0, altitude) / 15));
					gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
				}
			}
			if (scene.cloud > 0.04) {
				shared(clouds);
				clouds.set.cloud?.(scene.cloud);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			if (scene.city > 0.1) {
				shared(lamps);
				gl.drawArrays(gl.POINTS, 0, 900);
			}
		},
		close() {
			closed = true;
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
	};
}
