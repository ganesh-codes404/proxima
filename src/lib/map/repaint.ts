import { glowPaint } from './glow.ts';

// The glow pictures and the regions' overlay tiles are palette PNGs: each pixel holds a shade along the ramp, and one
// palette says what colour each shade is. Giving them the light map's colours (GLOW_ON_MAP) only means writing a new
// palette and transparency chunk; the pixels, and so the data, are untouched. scripts/build-sky-glow.mjs and
// pipeline/cosmos_pipeline/overlay.py write them, with shade i of n standing for i / (n - 1) along the ramp.

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Uint8Array) {
	let c = 0xffffffff;
	for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	out.set([...type].map((letter) => letter.charCodeAt(0)), 4);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}

/** The same picture with the light map's colours. Anything that is not a palette PNG comes back as it was. */
export function repaintGlow(png: Uint8Array): Uint8Array {
	if (png.length < 33 || SIGNATURE.some((byte, i) => png[i] !== byte) || png[25] !== 3) return png;
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	const parts: Uint8Array[] = [png.subarray(0, 8)];
	for (let at = 8; at + 12 <= png.length; ) {
		const length = view.getUint32(at);
		const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
		const whole = png.subarray(at, at + 12 + length);
		at += 12 + length;
		if (type === 'tRNS') continue; // written again just after the palette
		if (type !== 'PLTE') {
			parts.push(whole);
			continue;
		}
		const shades = length / 3;
		const paints = Array.from({ length: shades }, (_, i) => glowPaint(shades > 1 ? i / (shades - 1) : 0));
		parts.push(chunk('PLTE', Uint8Array.from(paints.flatMap(([r, g, b]) => [r, g, b]))));
		parts.push(chunk('tRNS', Uint8Array.from(paints.map(([, , , opacity]) => opacity))));
	}
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

/** A glow picture on Cosmos itself, repainted, as an address the map can load. Falls back to the picture as it is. */
export async function repaintedPicture(url: string): Promise<string> {
	try {
		const response = await fetch(url);
		if (!response.ok) return url;
		const bytes = repaintGlow(new Uint8Array(await response.arrayBuffer()));
		return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
	} catch {
		return url;
	}
}
