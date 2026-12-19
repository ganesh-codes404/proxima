/** The sunlit part of the Moon, centred on 0,0, with its lit side to the right. `lit` runs from 0 to 1. */
export function litPath(radius: number, lit: number): string {
	const edge = (radius * Math.abs(1 - 2 * lit)).toFixed(2);
	return `M0 ${-radius}A${radius} ${radius} 0 0 1 0 ${radius}A${edge} ${radius} 0 0 ${lit > 0.5 ? 1 : 0} 0 ${-radius}Z`;
}
