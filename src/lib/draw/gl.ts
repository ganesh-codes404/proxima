// The few WebGL steps every drawing shares.

export type Program = { use(): void; set: Record<string, (...values: number[]) => void>; matrix(name: string, values: number[]): void };

export function open(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
	return canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
}

export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
	const made = gl.createProgram();
	for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
		const shader = gl.createShader(kind)!;
		gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${text}`);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? 'A drawing program did not compile');
		gl.attachShader(made, shader);
	}
	gl.linkProgram(made);
	if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(made) ?? 'A drawing program did not link');

	const set: Program['set'] = {};
	const at = new Map<string, WebGLUniformLocation>();
	const count = (gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS) as number) ?? 0;
	for (let i = 0; i < count; i++) {
		const { name, type } = gl.getActiveUniform(made, i)!;
		const where = gl.getUniformLocation(made, name)!;
		at.set(name, where);
		set[name] = (...v) => {
			if (type === gl.SAMPLER_2D) gl.uniform1i(where, v[0]!);
			else if (type === gl.FLOAT_VEC2) gl.uniform2f(where, v[0]!, v[1]!);
			else if (type === gl.FLOAT_VEC3) gl.uniform3f(where, v[0]!, v[1]!, v[2]!);
			else gl.uniform1f(where, v[0]!);
		};
	}
	return {
		use: () => gl.useProgram(made),
		set,
		/** Nine numbers, row by row. */
		matrix: (name, values) => void (at.has(name) && gl.uniformMatrix3fv(at.get(name)!, true, values))
	};
}

type PictureOptions = {
	wrap?: boolean;
	levels?: boolean;
	/** Up to how many samples to read along a slanted footprint, where the chip can. */
	angles?: number;
	/** Called once the file has arrived, just before its pixels are decoded. Throwing stops the load. */
	decoding?: () => void;
};

/**
 * Loads a picture onto the graphics chip, bound to `unit`. The pixels are decoded off the main thread, so nothing
 * stutters. Throws, leaving nothing behind, if the chip cannot hold it.
 */
export async function picture(gl: WebGL2RenderingContext, url: string, unit: number, { wrap = true, levels = true, angles = 1, decoding }: PictureOptions = {}) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${response.status} from ${url}`);
	const file = await response.blob();
	decoding?.();
	const image = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
	const { width, height } = image;
	const largest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
	if (width > largest || height > largest) {
		image.close();
		throw new Error('This picture is too large for the graphics chip');
	}
	const texture = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	gl.getError(); // forget earlier mistakes, so the check below is about this picture
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
	image.close();
	if (levels) gl.generateMipmap(gl.TEXTURE_2D);
	if (gl.getError() === gl.OUT_OF_MEMORY) {
		gl.deleteTexture(texture);
		throw new Error('The graphics chip has no room for this picture');
	}
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	const slanted = angles > 1 && gl.getExtension('EXT_texture_filter_anisotropic');
	if (slanted) gl.texParameterf(gl.TEXTURE_2D, slanted.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(angles, gl.getParameter(slanted.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
	return { texture, width, height };
}

/** A triangle that covers everything, worked out from the corner number alone. */
export const EVERYWHERE = `
out vec2 at; // -1 to 1, up is positive
void main() {
	at = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
	gl_Position = vec4(at, 0., 1.);
}`;
