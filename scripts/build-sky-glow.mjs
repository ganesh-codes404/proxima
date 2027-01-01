// Draws the place list's sky glow picture and prints the level at each destination. Run by hand, only when the
// sky glow changes:
//   npm run sky-glow
//   npm run sky-glow -- --wide   the picture under Explore's map instead: all the six states, at half the detail
// It reads the 2025 sky glow the pipeline makes into its cache (pipeline/cosmos_pipeline/skyglow.py): the 2015 world
// atlas of sky brightness (https://doi.org/10.5880/GFZ.1.4.2016.001, CC BY-NC 4.0) raised by the growth of NASA
// Black Marble satellite light from 2014 to 2025. Any pipeline step that reads the sky glow makes it.
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { destinations } from '../src/content/destinations/index.ts';
import { GLOW_RAMP, glowBand, glowShade, NATURAL_SKY } from '../src/lib/map/glow.ts';
import { REGION, STATES_GLOW } from '../src/lib/map/region.ts';

const folder = new URL('../pipeline/cache/skyglow/', import.meta.url);
const made = JSON.parse(readFileSync(new URL('made.json', folder), 'utf8'));
const atlas = openSync(new URL(made.glow, folder), 'r');
const read = (at, length) => {
	const bytes = Buffer.alloc(length);
	if (readSync(atlas, bytes, 0, length, at) !== length) throw new Error('The sky glow file is cut short');
	return bytes;
};

// The file is a plain grid of uncompressed 128 by 128 tiles. Check that before trusting any number from it.
const tags = {};
const directory = read(4, 4).readUInt32LE();
const count = read(directory, 2).readUInt16LE();
for (let i = 0; i < count; i++) {
	const entry = read(directory + 2 + i * 12, 12);
	const short = entry.readUInt16LE(2) === 3 && entry.readUInt32LE(4) === 1;
	tags[entry.readUInt16LE(0)] = short ? entry.readUInt16LE(8) : entry.readUInt32LE(8);
}
const [WIDTH, HEIGHT, TILE] = [made.columns, made.rows, 128];
if (tags[256] !== WIDTH || tags[257] !== HEIGHT || tags[258] !== 32 || tags[259] !== 1 || tags[322] !== TILE || tags[339] !== 3) {
	throw new Error('This is not the sky glow file this script understands');
}
const CELL = made.cell;
const [LEFT, TOP] = [made.west, made.north];
const tiles = new Map();
function pixel(column, row) {
	const index = Math.floor(row / TILE) * Math.ceil(WIDTH / TILE) + Math.floor(column / TILE);
	if (!tiles.has(index)) tiles.set(index, read(read(tags[324] + 4 * index, 4).readUInt32LE(), TILE * TILE * 4));
	return tiles.get(index).readFloatLE(4 * ((row % TILE) * TILE + (column % TILE)));
}
const brightness = ({ lat, lon }) => pixel(Math.floor((lon - LEFT) / CELL), Math.floor((TOP - lat) / CELL));

// The six states fill the sky glow's own extent; Explore draws it at half the detail, which a whole-state view cannot show.
const WIDE = process.argv.includes('--wide');
const BOX = WIDE ? STATES_GLOW : REGION;
const STEP = WIDE ? 2 : 1;

// Web maps stretch north and south, so rows are spaced the way the map draws them.
const stretch = (lat) => Math.asinh(Math.tan((lat * Math.PI) / 180));
const flatten = (y) => (Math.atan(Math.sinh(y)) * 180) / Math.PI;
const [top, bottom] = [stretch(BOX.north), stretch(BOX.south)];
const width = Math.round((BOX.east - BOX.west) / (CELL * STEP));
const height = Math.round((width * (top - bottom)) / (((BOX.east - BOX.west) * Math.PI) / 180));
const SHADES = 64;
const rows = Buffer.alloc(height * (width + 1));
for (let y = 0; y < height; y++) {
	const lat = flatten(top - ((y + 0.5) / height) * (top - bottom));
	for (let x = 0; x < width; x++) {
		const value = brightness({ lat, lon: BOX.west + (x + 0.5) * CELL * STEP });
		rows[y * (width + 1) + 1 + x] = Math.round(glowShade(value / NATURAL_SKY) * (SHADES - 1));
	}
}

const chunk = (type, data) => {
	const body = Buffer.concat([Buffer.from(type), data]);
	const ends = [Buffer.alloc(4), Buffer.alloc(4)];
	ends[0].writeUInt32BE(data.length);
	ends[1].writeUInt32BE(crc32(body));
	return Buffer.concat([ends[0], body, ends[1]]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header.set([8, 3, 0, 0, 0], 8); // 8 bits, colours from a palette
const shades = Array.from({ length: SHADES }, (_, i) => i / (SHADES - 1));
const { from, to } = GLOW_RAMP;
const picture = Buffer.concat([
	Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
	chunk('IHDR', header),
	chunk('PLTE', Buffer.from(shades.flatMap((s) => from.map((c, i) => Math.round(c + (to[i] - c) * s))))),
	chunk('tRNS', Buffer.from(shades.map((s) => Math.round(225 * Math.min(1, s * 1.6))))),
	chunk('IDAT', deflateSync(rows, { level: 9 })),
	chunk('IEND', Buffer.alloc(0))
]);
writeFileSync(new URL(WIDE ? '../src/content/sky-glow-wide.png' : '../src/content/sky-glow.png', import.meta.url), picture);
console.log(`Drew ${width} by ${height}, ${Math.round(picture.length / 1024)} KB`);
if (WIDE) process.exit(0);
for (const { id, at } of destinations) {
	const value = brightness(at);
	console.log(`${id}: level ${glowBand(value)}, ${(value / NATURAL_SKY).toFixed(2)} times a natural sky, in ${made.year}`);
}
closeSync(atlas);
