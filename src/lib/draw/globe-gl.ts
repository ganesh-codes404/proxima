import type { Globe } from '../sky/globe.ts';

// How a world is shaded, shared by the close-ups and the Moon in the sky.
// Rays run straight into the screen and meet a slightly flattened ball, so rings and shadows fall where they should.
export const GLOBE = `
uniform sampler2D skin;
uniform sampler2D slopes;
uniform sampler2D rings;
uniform mat3 axes; // rows are the world's own axes on screen
uniform vec3 sun;
uniform float squash; // pole radius over equator radius
uniform float relief; // above 0 for ground with mountains
uniform float ringed;
uniform float ashen; // earthshine on the dark side of the Moon
uniform float sizePx; // radius on screen
uniform vec2 texels; // of the skin

const float PI = 3.14159265;
const float INNER = 1.239, OUTER = 2.327;

// Where a ray meets the ball, in the world's own directions, or -1.
float meet(vec3 from, vec3 way, out float edge) {
	vec3 f = from / vec3(1., 1., squash), w = way / vec3(1., 1., squash);
	float a = dot(w, w), b = dot(f, w), c = dot(f, f) - 1.;
	float inside = b * b - a * c;
	edge = inside / a;
	return inside < 0. ? -1. : (-b - sqrt(inside)) / a;
}
// blur is how much of the ring one pixel covers, so thin rings seen edge-on stay smooth.
vec4 ringAt(vec3 p, float blur) {
	float r = length(p.xy);
	vec4 c = textureLod(rings, vec2((r - INNER) / (OUTER - INNER), .5), log2(max(1., blur * 2048. / (OUTER - INNER))));
	c.a *= smoothstep(INNER - blur, INNER + blur, r) * (1. - smoothstep(OUTER - blur, OUTER + blur, r));
	return c;
}

// Colour with coverage in alpha, not yet multiplied together.
vec4 world(vec2 at) {
	vec3 from = axes * vec3(at, 8.), way = axes * vec3(0., 0., -1.), light = axes * sun;
	float edge, unused;
	float near = meet(from, way, edge);
	vec4 result = vec4(0.);
	if (near > 0.) {
		vec3 p = from + way * near;
		vec3 n = normalize(p / vec3(1., 1., squash * squash));
		float lon = atan(p.y, p.x), lat = asin(clamp(p.z / squash, -1., 1.));
		vec2 uv = vec2(.5 + lon / (2. * PI), .5 - lat / PI);
		float facing = max(dot(n, -way), .0);
		float level = max(0., log2(texels.x / (2. * PI * sizePx)) + .35 * log2(1. / max(facing, .12)));
		vec3 colour = pow(textureLod(skin, uv, level).rgb, vec3(2.2));
		vec3 bumped = n;
		if (relief > 0.) {
			vec2 s = (textureLod(slopes, uv, level).rg * 255. - 127.5) / 180.;
			vec3 east = normalize(vec3(-p.y, p.x, 1e-5)), north = cross(n, east);
			bumped = normalize(n - relief * (s.x * east + s.y * north));
		}
		float lit = dot(bumped, light), flat_ = dot(n, light);
		float shade;
		if (relief > 0.) {
			// Dust scatters light straight back, so the full Moon looks flat and not like a ball.
			float m0 = max(lit, 0.);
			shade = 1.9 * m0 / (m0 + facing + .12) * smoothstep(-.04, .05, flat_);
		} else {
			shade = pow(max(lit, 0.), .75) * mix(.55, 1., pow(facing, .5)) * 1.25;
		}
		if (ringed > 0.) {
			// The rings cast a shadow on the ball.
			float t = -p.z / light.z;
			if (t > 0.) shade *= 1. - .85 * ringAt(p + light * t, .01).a;
		}
		colour = colour * (shade + ashen * vec3(.55, .75, 1.));
		result = vec4(colour, clamp(edge * sizePx * .5 + .5, 0., 1.));
	}
	if (ringed > 0.) {
		float t = -from.z / way.z;
		vec3 p = from + way * t;
		float slant = length(p.xy) > 0. ? abs(dot(normalize(p.xy), normalize(way.xy + 1e-5))) : 0.;
		vec4 ring = ringAt(p, mix(1., 1. / max(abs(way.z), .02), slant) / sizePx);
		ring.rgb = pow(ring.rgb, vec3(2.2));
		bool behind = meet(p, light, unused) > 0.;
		float shadow = behind || dot(p, light) < 0. ? mix(1., .03, smoothstep(-.012, .012, unused)) : 1.;
		// Lit side bright, and the side turned from the Sun only glows through.
		float side = sign(light.z) == sign(-way.z) ? 1. : .3;
		ring.rgb *= 1.15 * shadow * side;
		bool infront = near < 0. || t < near;
		if (infront) {
			float a = ring.a + result.a * (1. - ring.a);
			result = vec4((ring.rgb * ring.a + result.rgb * result.a * (1. - ring.a)) / max(a, 1e-4), a);
		}
	}
	return result;
}`;

/** The world's axes as rows, ready for the shader. */
export const axesOf = ({ axes }: Pick<Globe, 'axes'>) => axes.flat();
