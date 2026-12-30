// Rebuilds src/content/art from its original sources. Run only when they need to change:
//   npm run sky-art -- path/to/folder
//   npm run sky-art -- path/to/folder --only milky-way     (or stars, moon, planets)
// The folder must hold the files named below, or those of the one part chosen. Where each one comes
// from, and its licence, is in docs/data-sources.md. Needs `ffmpeg` and `cwebp`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = process.argv[2];
if (!from) throw new Error('Say which folder holds the originals: npm run sky-art -- path/to/folder');
const PARTS = ['stars', 'milky-way', 'moon', 'planets'];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (only !== null && !PARTS.includes(only)) throw new Error(`--only takes one of ${PARTS.join(', ')}`);
const wanted = (part) => only === null || only === part;
const to = fileURLToPath(new URL('../src/content/art/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'cosmos-art-'));
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const webp = (input, name, quality, ...args) => execFileSync('cwebp', ['-quiet', '-q', String(quality), '-sharp_yuv', ...args, input, '-o', join(to, name)]);

// The stars a person can see without help under a truly dark sky, as small whole numbers:
// right ascension, declination, brightness and colour, two bytes each, brightest first.
const FAINTEST = 6.5;
let starCount = 0;
if (wanted('stars')) {
	const stars = JSON.parse(readFileSync(join(from, 'stars8.json'), 'utf8')).features
		.map(({ properties, geometry: { coordinates: [ra, dec] } }) => ({ ra: (ra + 360) % 360, dec, magnitude: Number(properties.mag), colour: Number(properties.bv) || 0.5 }))
		.filter(({ magnitude }) => magnitude <= FAINTEST)
		.sort((a, b) => a.magnitude - b.magnitude);
	const packed = Buffer.alloc(stars.length * 8);
	stars.forEach(({ ra, dec, magnitude, colour }, i) => {
		packed.writeUInt16LE(Math.round((ra / 360) * 65535), i * 8);
		packed.writeInt16LE(Math.round((dec / 90) * 32767), i * 8 + 2);
		packed.writeInt16LE(Math.round(magnitude * 1000), i * 8 + 4);
		packed.writeInt16LE(Math.round(colour * 1000), i * 8 + 6);
	});
	writeFileSync(join(to, 'stars.bin'), packed);
	starCount = stars.length;
}

// The Milky Way, from the 8K original. It holds true light levels, so they are stored as square roots
// to keep the faint parts, and squared again when drawn. Each pixel holds its share of the light, so an
// 8K pixel holds a quarter of what a 4K pixel over the same patch of sky does: both pictures are kept at
// the 4K map's light for each patch of sky, which the drawing was tuned on. Phones draw the sky at twice
// their screen's size, where the 8K picture shows each pixel; the 4K one, every pixel the light of four,
// loads first and stays for graphics chips that cannot hold the larger (src/lib/draw/sky-gl.ts).
if (wanted('milky-way')) {
	const [w, h] = [8192, 4096];
	const raw = join(work, 'sky.raw');
	ffmpeg('-i', join(from, 'milkyway_2020_8k.exr'), '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', raw);
	const bytes = readFileSync(raw);
	const light = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
	if (light.length !== w * h * 3) throw new Error(`The Milky Way original is not ${w} by ${h}`);
	rmSync(raw);
	const ppm = (name, width, height, pixels) => {
		const file = join(work, name);
		writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), pixels]));
		return file;
	};
	const encode = (value) => Math.round(255 * Math.sqrt(Math.min(1, value)));
	const planes = [[0, 2], [1, 0], [2, 1]]; // red, green, blue from ffmpeg's green, blue, red planes
	const full = Buffer.alloc(w * h * 3);
	for (let i = 0; i < w * h; i++) for (const [channel, plane] of planes) full[i * 3 + channel] = encode(4 * light[plane * w * h + i]);
	webp(ppm('sky-8k.ppm', w, h, full), 'milky-way-8k.webp', 64); // its fine grain is unresolved stars: 64 looks the same as 80, 2 MB lighter
	// Half the size, each pixel the light of four, added before the square root.
	const [hw, hh] = [w / 2, h / 2];
	const half = Buffer.alloc(hw * hh * 3);
	for (let y = 0; y < hh; y++) {
		for (let x = 0; x < hw; x++) {
			const a = 2 * y * w + 2 * x;
			for (const [channel, plane] of planes) {
				const at = plane * w * h;
				half[(y * hw + x) * 3 + channel] = encode(light[at + a] + light[at + a + 1] + light[at + a + w] + light[at + a + w + 1]);
			}
		}
	}
	const small = ppm('sky.ppm', hw, hh, half);
	webp(small, 'milky-way.webp', 82);
	// Its bright middle, turned upright, for links to it.
	const heart = join(work, 'heart.png');
	ffmpeg('-i', small, '-vf', 'crop=1400:1388:2413:660,rotate=0.62:ow=800:oh=1000,eq=contrast=1.15:brightness=0.03:saturation=1.35', heart);
	webp(heart, 'milky-way-heart.webp', 80);
}

// The Moon: its colour, and which way its ground slopes, so craters cast the right shading.
if (wanted('moon')) {
	const colour = join(work, 'moon.ppm');
	ffmpeg('-i', join(from, 'moon_color.tif'), '-pix_fmt', 'rgb24', colour);
	webp(colour, 'moon.webp', 82);
	webp(colour, 'moon-small.webp', 82, '-resize', '1024', '512');

	// The side that faces Earth, as a small disc for calendars and drawings.
	{
		const map = readFileSync(colour).subarray(-4096 * 2048 * 3);
		const size = 480;
		const disc = Buffer.alloc(size * size * 4);
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const [px, py] = [((x + 0.5) / size) * 2 - 1, 1 - ((y + 0.5) / size) * 2];
				const r2 = px * px + py * py;
				if (r2 > 1) continue;
				const u = Math.floor((0.5 + Math.atan2(px, Math.sqrt(1 - r2)) / (2 * Math.PI)) * 4096);
				const v = Math.floor((0.5 - Math.asin(py) / Math.PI) * 2048);
				const i = (y * size + x) * 4;
				map.copy(disc, i, (v * 4096 + u) * 3, (v * 4096 + u) * 3 + 3);
				disc[i + 3] = Math.min(255, (1 - Math.sqrt(r2)) * size * 128);
			}
		}
		const raw = join(work, 'disc.raw');
		const png = join(work, 'disc.png');
		writeFileSync(raw, disc);
		ffmpeg('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${size}x${size}`, '-i', raw, png);
		webp(png, 'moon-disc.webp', 84);
	}

	const [w, h] = [4096, 2048];
	const raw = join(work, 'height.raw');
	ffmpeg('-i', join(from, 'moon_height.tif'), '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray16le', raw);
	const bytes = readFileSync(raw);
	const half = new Uint16Array(bytes.buffer, bytes.byteOffset, w * h); // half metres
	const metres = (x, y) => half[Math.max(0, Math.min(h - 1, y)) * w + ((x + w) % w)] / 2;
	const step = (2 * Math.PI * 1_737_400) / w;
	const out = Buffer.alloc(w * h * 3);
	const pack = (slope) => Math.max(0, Math.min(255, Math.round(127.5 + slope * 180)));
	for (let y = 0; y < h; y++) {
		const across = step * Math.max(0.05, Math.cos((0.5 - (y + 0.5) / h) * Math.PI));
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 3;
			out[i] = pack((metres(x + 1, y) - metres(x - 1, y)) / (2 * across)); // rise towards the east
			out[i + 1] = pack((metres(x, y - 1) - metres(x, y + 1)) / (2 * step)); // rise towards the north
			out[i + 2] = 128;
		}
	}
	const ppm = join(work, 'slopes.ppm');
	writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`), out]));
	ffmpeg('-i', ppm, '-pix_fmt', 'yuvj444p', '-q:v', '5', join(to, 'moon-slopes.jpg'));
}

if (wanted('planets')) {
	for (const planet of ['mercury', 'mars', 'jupiter', 'saturn']) webp(join(from, `2k_${planet}.jpg`), `${planet}.webp`, 86);
	webp(join(from, '2k_venus_atmosphere.jpg'), 'venus.webp', 86);
	webp(join(from, '2k_saturn_ring_alpha.png'), 'saturn-rings.webp', 92, '-exact');
	const nebula = join(work, 'orion.png');
	ffmpeg('-i', join(from, 'orion.jpg'), '-vf', 'scale=2000:2000:flags=lanczos', nebula);
	webp(nebula, 'orion-nebula.webp', 80);
}
rmSync(work, { recursive: true });
console.log(only ? `Saved ${only}.` : `Saved ${starCount} stars and the pictures.`);
