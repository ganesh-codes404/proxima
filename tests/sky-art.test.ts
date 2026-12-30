import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { FINE_BAND_KEY, mayTryFineBand } from '../src/lib/draw/sky-gl.ts';

const art = (name: string) => readFileSync(new URL(`../src/content/art/${name}`, import.meta.url));

/** Width and height from a WebP file's header, whichever of its three kinds it is. */
function webpSize(file: Buffer): [number, number] {
	expect(file.toString('ascii', 0, 4) + file.toString('ascii', 8, 12)).toBe('RIFFWEBP');
	const kind = file.toString('ascii', 12, 16);
	if (kind === 'VP8 ') return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
	if (kind === 'VP8L') {
		const bits = file.readUInt32LE(21);
		return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
	}
	if (kind === 'VP8X') return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
	throw new Error(`Not a WebP kind this test knows: ${kind}`);
}

describe('the Milky Way pictures', () => {
	test('the 8K is NASA’s full map, and the 4K that loads first is half its size', () => {
		expect(webpSize(art('milky-way-8k.webp'))).toEqual([8192, 4096]);
		expect(webpSize(art('milky-way.webp'))).toEqual([4096, 2048]);
	});

	test('the 8K stays under 8 MB, so a phone app and a web visit that opens the full sky can carry it', () => {
		expect(art('milky-way-8k.webp').length).toBeLessThan(8 * 1024 * 1024);
		expect(art('milky-way.webp').length).toBeLessThan(2 * 1024 * 1024);
	});

	test('the drawing gets its glow from either size, and its detail from what each screen pixel covers', () => {
		const source = readFileSync(new URL('../src/lib/draw/sky-gl.ts', import.meta.url), 'utf8');
		expect(source).toContain('textureLod(band, uv, 4. + shift)');
		expect(source).toContain('textureLod(band, uv, 3. + shift)');
		expect(source).toContain('textureGrad(band, uv, across, down)');
		// A fixed sharpest level would shimmer once the 8K is drawn smaller than itself.
		expect(source).not.toMatch(/textureLod\(band, uv, 0\.\)/);
	});
});

describe('who gets the 8K Milky Way', () => {
	afterEach(() => vi.unstubAllGlobals());
	const chip = (largest: number) => ({ MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => largest }) as unknown as WebGL2RenderingContext;
	function storage(value: string | null, refuses = false) {
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => {
				if (refuses) throw new Error('No storage here');
				return key === FINE_BAND_KEY ? value : null;
			}
		});
	}
	const phone = {} as Navigator;

	test('a chip that holds it, on a device with nothing against it', () => {
		storage(null);
		expect(mayTryFineBand(chip(16384), phone)).toBe(true);
		expect(mayTryFineBand(chip(8192), phone)).toBe(true);
	});

	test('not on a chip too small for it, little memory, or a wish to save data', () => {
		storage(null);
		expect(mayTryFineBand(chip(4096), phone)).toBe(false);
		expect(mayTryFineBand(chip(16384), { deviceMemory: 2 } as Navigator & { deviceMemory: number })).toBe(false);
		expect(mayTryFineBand(chip(16384), { deviceMemory: 4 } as Navigator & { deviceMemory: number })).toBe(true);
		expect(mayTryFineBand(chip(16384), { connection: { saveData: true } } as unknown as Navigator)).toBe(false);
	});

	test('not again where it failed, or where a try never finished, as when the phone closed the page', () => {
		storage('failed');
		expect(mayTryFineBand(chip(16384), phone)).toBe(false);
		storage('trying');
		expect(mayTryFineBand(chip(16384), phone)).toBe(false);
	});

	test('not where the guard cannot be kept', () => {
		storage(null, true);
		expect(mayTryFineBand(chip(16384), phone)).toBe(false);
	});
});
