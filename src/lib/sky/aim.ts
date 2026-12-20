import type { Direction } from './stars.ts';

const RAD = Math.PI / 180;

/** What a phone reports about how it is held, in degrees. `compass` is where its top edge points, if it knows. */
export type Held = { alpha: number; beta: number; gamma: number; compass?: number | null };

/** The compass only makes sense while the top edge points more along the ground than up. */
const compassIsGood = ({ beta, gamma }: Held) => beta > -60 && beta < 60 && Math.abs(gamma) < 50;

/**
 * Turns the way a phone is held into the direction its back is facing, which is the patch of sky behind it.
 * Phones measure turning from an unknown starting point, so the compass is used to find north,
 * and that correction is kept while the phone is held up and the compass cannot be trusted.
 */
export function aimer() {
	let north: number | null = null;
	return (held: Held): Direction & { foundNorth: boolean } => {
		const { alpha, beta, gamma, compass } = held;
		if (typeof compass === 'number' && compass >= 0 && compassIsGood(held)) {
			const seen = compass + alpha;
			// Compasses wander, so follow them slowly.
			north = north === null ? seen : north + 0.08 * (((seen - north + 540) % 360 + 360) % 360 - 180);
		}
		const [sa, ca, sb, cb, sg, cg] = [alpha, beta, gamma].flatMap((angle) => [Math.sin(angle * RAD), Math.cos(angle * RAD)]) as [number, number, number, number, number, number];
		const east = -(ca * sg + sa * sb * cg);
		const northward = -(sa * sg - ca * sb * cg);
		const up = -(cb * cg);
		return {
			altitude: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
			azimuth: (((Math.atan2(east, northward) / RAD + (north ?? 0)) % 360) + 360) % 360,
			foundNorth: north !== null
		};
	};
}
