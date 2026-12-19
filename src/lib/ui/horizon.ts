import type { Direction } from '#lib/sky/stars.ts';

// Piles of rounded granite, like the hills of the Deccan, along the bottom of the sky.
// It is a drawing, not anyone's real skyline. It is the same every time, so turning feels solid.

export type Boulder = { azimuth: number; outline: Direction[] };

/** The same "random" numbers every time. */
function dice(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

function build(): Boulder[] {
	const roll = dice(1729);
	const made: Boulder[] = [];
	const add = (azimuth: number, middle: number, halfWidth: number, halfHeight: number) => {
		const lean = (roll() - 0.5) * 0.5;
		const square = 2.3 + roll() * 0.9; // between an ellipse and a worn block
		const outline = Array.from({ length: 22 }, (_, i) => {
			const angle = (i / 22) * 2 * Math.PI;
			const [c, s] = [Math.cos(angle), Math.sin(angle)];
			const reach = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
			return {
				azimuth: azimuth + reach * (c * halfWidth + s * halfHeight * lean),
				altitude: middle + reach * (s * halfHeight - c * halfWidth * lean * 0.25)
			};
		});
		made.push({ azimuth, outline });
	};
	// Each pile: a few stones on top first, so the lower ones overlap them.
	for (let azimuth = 6; azimuth < 360; azimuth += 24 + roll() * 16) {
		const size = 0.75 + roll() * 0.55;
		if (roll() > 0.45) add(azimuth + (roll() - 0.5) * 2, 6.1 * size, (1 + roll() * 0.5) * size, (0.95 + roll() * 0.4) * size);
		for (const side of [-1, 1]) {
			add(azimuth + side * (1.5 + roll()) * size, (3.5 + roll() * 0.5) * size, (1.7 + roll() * 0.8) * size, (1.4 + roll() * 0.4) * size);
		}
		for (const side of [-2, -1, 0, 1, 2]) {
			add(azimuth + side * 2.7 * size + (roll() - 0.5), (1.1 - Math.abs(side) * 0.2) * size, (1.8 + roll() * 1.1) * size, (1.5 + roll() * 0.7) * size);
		}
	}
	// Loose stones between the piles.
	for (let azimuth = 0; azimuth < 360; azimuth += 4 + roll() * 7) {
		add(azimuth, 0.1, 1 + roll() * 1.4, 0.7 + roll() * 0.8);
	}
	return made;
}

export const boulders = build();
/** Height of the open ground between boulders, in degrees. */
export const plain = (azimuth: number) => 0.35 + 0.25 * Math.sin(azimuth * 0.105);
