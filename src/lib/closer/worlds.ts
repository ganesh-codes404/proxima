import jupiter from '#content/art/jupiter.webp';
import mars from '#content/art/mars.webp';
import mercury from '#content/art/mercury.webp';
import moon from '#content/art/moon.webp';
import moonSmall from '#content/art/moon-small.webp';
import moonSlopes from '#content/art/moon-slopes.jpg';
import saturn from '#content/art/saturn.webp';
import venus from '#content/art/venus.webp';
import type { GlobeName } from '../sky/globe.ts';

export type World = {
	id: string;
	body: GlobeName;
	name: string;
	skin: string;
	smallSkin?: string;
	slopes?: string;
	/** Pole radius over equator radius. */
	squash: number;
	ringed?: boolean;
	/** How bright to draw it. Every world is drawn bright enough to see well. */
	exposure: number;
	/** Width at the equator, km. NASA planetary fact sheets. */
	widthKm: number;
	/** What eyes alone see. */
	eyes: string;
	/** True things worth telling someone. */
	facts: string[];
	source: string;
};
export const EARTH_KM = 12_756;

export const worlds: World[] = [
	{
		id: 'moon', body: 'Moon', name: 'The Moon', skin: moon, smallSkin: moonSmall, slopes: moonSlopes, squash: 1, exposure: 1.9, widthKm: 3_475,
		eyes: 'This is the real Moon, turned and lit as it is now. Steady binoculars will show you the larger craters along the line between light and dark.',
		facts: ['The dark patches are plains of lava that flowed and cooled billions of years ago.', 'We only ever see one side from Earth. Drag it round to see the far side.'],
		source: 'https://science.nasa.gov/moon/facts/'
	},
	{
		id: 'jupiter', body: 'Jupiter', name: 'Jupiter', skin: jupiter, squash: 0.93513, exposure: 2.6, widthKm: 142_984,
		eyes: 'With your eyes it is a very bright, steady, cream-coloured dot. Binoculars held still can show up to four of its moons beside it.',
		facts: ['Its Great Red Spot is a storm wider than Earth.', 'It turns once in about 10 hours, the fastest spin of any planet.'],
		source: 'https://science.nasa.gov/jupiter/jupiter-facts/'
	},
	{
		id: 'saturn', body: 'Saturn', name: 'Saturn', skin: saturn, squash: 0.90204, ringed: true, exposure: 2.7, widthKm: 120_536,
		eyes: 'With your eyes it is a steady, slightly golden dot. A small telescope is enough to see the rings, tilted just as they are here.',
		facts: ['The rings are billions of pieces of ice and rock, from dust grains to chunks as big as houses.', 'Most of the main rings are only about 10 metres thick.'],
		source: 'https://science.nasa.gov/saturn/facts/'
	},
	{
		id: 'mars', body: 'Mars', name: 'Mars', skin: mars, squash: 0.99411, exposure: 2.5, widthKm: 6_792,
		eyes: 'With your eyes it is a steady orange dot. The colour is real: it comes from rust in the dust.',
		facts: ['It has the largest volcano in the solar system, Olympus Mons, which dwarfs Everest.', 'A day there is only a little longer than ours, at 24.6 hours.'],
		source: 'https://science.nasa.gov/mars/facts/'
	},
	{
		id: 'venus', body: 'Venus', name: 'Venus', skin: venus, squash: 1, exposure: 2.4, widthKm: 12_104,
		eyes: 'With your eyes it is the brightest dot in the sky, brilliant white. A small telescope shows it has phases, like the Moon.',
		facts: ['It is the hottest planet. Its thick air traps heat, and the ground is hot enough to melt lead.', 'What you see here is the top of its clouds. They never clear.'],
		source: 'https://science.nasa.gov/venus/venus-facts/'
	},
	{
		id: 'mercury', body: 'Mercury', name: 'Mercury', skin: mercury, squash: 1, exposure: 2.7, widthKm: 4_879,
		eyes: 'With your eyes it is a small dot, low in the glow after sunset or before sunrise. Many people never notice it.',
		facts: ['Its year lasts only 88 days, the shortest of any planet.', 'It is only a little larger than our Moon.'],
		source: 'https://science.nasa.gov/mercury/facts/'
	}
];
export const worldFor = (body: string) => worlds.find((world) => world.body === body);

/** Where to look closer at something suggested for tonight, if there is anywhere. */
export const closerTo = (id: string) => (id === 'orion' ? '/closer/orion-nebula' : worldFor(id) && `/closer/${worldFor(id)!.id}`);
