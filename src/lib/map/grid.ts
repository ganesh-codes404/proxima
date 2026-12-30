import type { GeoPoint } from '../core/contracts.ts';
import type { DarknessAt } from './darkness.ts';
import { glowBand, NATURAL_SKY } from './glow.ts';

/**
 * The layout of a region's darkness grid, as darkness.json gives it: the 2025 sky glow over the whole map area, on the
 * atlas's own cells, and its growth since 2014 for each square of `change.side` by `change.side` cells. The bytes are in the file it
 * names. Made by write_grid in pipeline/cosmos_pipeline/darkness.py, which says how they are laid out.
 */
export type GridLayout = {
	file: string;
	/** The north-west corner of the grid: the atlas's own cell edges, so a little outside the map area. */
	west: number;
	north: number;
	/** Degrees, as the atlas file gives it. */
	cell: number;
	columns: number;
	rows: number;
	brightness: { logFrom: number; logTo: number; codes: number };
	/** The second model at every cell, one byte as a ratio to the brightness, after the change squares. */
	second?: { logFrom: number; logTo: number; codes: number };
	change: { side: number; columns: number; rows: number; verdicts: NonNullable<DarknessAt['change']>['verdict'][]; worked: boolean };
};

export type DarknessGrid = { layout: GridLayout; bytes: DataView; fromYear: number; toYear: number };

/** The grid read from its file. Throws when the file is not the size its layout says. */
export function readGrid(layout: GridLayout, buffer: ArrayBuffer, years: { fromYear: number; toYear: number }): DarknessGrid {
	const squares = layout.change.rows * layout.change.columns;
	const size = layout.rows * layout.columns * (layout.second ? 3 : 2) + squares * 5;
	if (buffer.byteLength !== size) throw new Error(`The darkness grid is ${buffer.byteLength} bytes, not ${size}`);
	return { layout, bytes: new DataView(buffer), ...years };
}

/** Four significant figures, as the pipeline gives a destination's. */
const significant = (value: number, digits: number) => Number(value.toPrecision(digits));

/**
 * The sky glow at a point, as darkness.json gives it for a destination, with the second model's value there and the
 * growth for the square it falls in.
 * Null outside the grid, or where the atlas has no value. A point on an edge belongs to the cell east or south of
 * it, as the pipeline reads the atlas.
 */
export function darknessAtPoint({ layout, bytes, fromYear, toYear }: DarknessGrid, { lat, lon }: GeoPoint): DarknessAt | null {
	const row = Math.floor((layout.north - lat) / layout.cell);
	const column = Math.floor((lon - layout.west) / layout.cell);
	if (!(row >= 0 && row < layout.rows && column >= 0 && column < layout.columns)) return null;
	const code = bytes.getUint16((row * layout.columns + column) * 2, true);
	if (code === 0) return null;
	const { logFrom, logTo, codes } = layout.brightness;
	const brightness = 10 ** (logFrom + ((code - 1) * (logTo - logFrom)) / (codes - 1));

	const { side, columns, rows, verdicts } = layout.change;
	const square = Math.floor(row / side) * columns + Math.floor(column / side);
	const squares = rows * columns;
	const start = layout.rows * layout.columns * 2;
	const verdict = bytes.getUint8(start + squares * 4 + square);
	const ratio = bytes.getUint16(start + square * 2, true);
	const change =
		verdict === 0
			? null
			: {
					fromYear,
					toYear,
					ratio: ratio === 0 ? null : ratio / 100,
					coverage: bytes.getUint16(start + squares * 2 + square * 2, true) / 1000,
					verdict: verdicts[verdict - 1]!
				};
	let second: number | null = null;
	if (layout.second) {
		const code = bytes.getUint8(start + squares * 5 + row * layout.columns + column);
		const { logFrom: from, logTo: to, codes: count } = layout.second;
		if (code > 0) second = significant(brightness * 10 ** (from + ((code - 1) * (to - from)) / (count - 1)), 4);
	}
	return { brightness: significant(brightness, 4), timesNatural: significant(brightness / NATURAL_SKY, 3), band: glowBand(brightness), second, change };
}
