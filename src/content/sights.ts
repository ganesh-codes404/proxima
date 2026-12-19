// Stars and star patterns a beginner can find from an Indian town, without equipment.
// Numbers are Hipparcos star numbers, found in stars.json. Lines join the stars of a pattern.
export type Sight = {
	id: string;
	name: string;
	/** The star that stands for the whole sight when working out where it is. */
	anchor: number;
	lines: [number, number][];
	/** Easiest first. Lower numbers are suggested sooner. */
	rank: number;
	what: string;
	find: string;
};

export const sights: Sight[] = [
	{
		id: 'orion',
		name: 'Orion, the hunter',
		anchor: 26311,
		lines: [[27989, 26727], [26727, 27366], [27366, 24436], [24436, 25930], [25930, 25336], [25336, 27989], [25930, 26311], [26311, 26727]],
		rank: 1,
		what: 'The easiest pattern to learn. Four bright stars make a tall box around a belt of three.',
		find: 'Look for three stars close together in a short, straight row.'
	},
	{
		id: 'sirius',
		name: 'Sirius',
		anchor: 32349,
		lines: [],
		rank: 2,
		what: 'The brightest star in the night sky.',
		find: "Follow the line of Orion's belt to the brightest star nearby."
	},
	{
		id: 'scorpius',
		name: 'Scorpius, the scorpion',
		anchor: 80763,
		lines: [[78820, 78401], [78401, 78265], [78401, 80112], [80112, 80763], [80763, 81266], [81266, 82396], [82396, 82514], [82514, 82729], [82729, 84143], [84143, 86228], [86228, 87073], [87073, 86670], [86670, 85927]],
		rank: 2,
		what: 'A long curling tail of stars that really does look like its name. The orange star at its heart is Antares.',
		find: 'Look for one orange star, then trace the long hook of stars curling away from it.'
	},
	{
		id: 'big-dipper',
		name: 'The Big Dipper, or Saptarishi',
		anchor: 59774,
		lines: [[54061, 53910], [53910, 58001], [58001, 59774], [59774, 54061], [59774, 62956], [62956, 65378], [65378, 67301]],
		rank: 3,
		what: 'Seven stars in the shape of a ladle, known in India as the seven sages.',
		find: 'Face north and look for a large bowl with a bent handle.'
	},
	{
		id: 'summer-triangle',
		name: 'The Summer Triangle',
		anchor: 91262,
		lines: [[91262, 97649], [97649, 102098], [102098, 91262]],
		rank: 4,
		what: 'Three bright stars, Vega, Altair and Deneb, that form a huge triangle.',
		find: 'Start with the brightest, Vega, then look for two more far apart from it.'
	},
	{
		id: 'arcturus',
		name: 'Arcturus',
		anchor: 69673,
		lines: [],
		rank: 4,
		what: 'A bright star with a warm orange colour, and one of the closest giant stars.',
		find: "Follow the curve of the Big Dipper's handle away from the bowl."
	},
	{
		id: 'southern-cross',
		name: 'The Southern Cross',
		anchor: 60718,
		lines: [[60718, 61084], [62434, 59747]],
		rank: 4,
		what: 'A small, famous cross that people in mainland Europe never get to see. Southern India can.',
		find: 'Look very low in the south, where nothing blocks the horizon.'
	},
	{
		id: 'leo',
		name: 'Leo, the lion',
		anchor: 49669,
		lines: [[49669, 49583], [49583, 50583], [50583, 50335], [50335, 48455], [48455, 47908], [50583, 54872], [54872, 57632], [57632, 54879], [54879, 49669]],
		rank: 5,
		what: 'A lion lying down. The bright star Regulus marks its front paw.',
		find: "Look for a backwards question mark. It is the lion's mane."
	},
	{
		id: 'canopus',
		name: 'Canopus',
		anchor: 30438,
		lines: [],
		rank: 5,
		what: 'The second-brightest star in the night sky, named Agastya in India.',
		find: 'Look low in the south, well below Sirius.'
	},
	{
		id: 'gemini-twins',
		name: 'Castor and Pollux, the twins',
		anchor: 37826,
		lines: [[36850, 37826]],
		rank: 6,
		what: 'Two stars of nearly equal brightness, side by side.',
		find: 'Look for a close pair, a short way from Orion.'
	},
	{
		id: 'great-square',
		name: 'The Great Square',
		anchor: 113963,
		lines: [[677, 113881], [113881, 113963], [113963, 1067], [1067, 677]],
		rank: 6,
		what: 'Four stars at the corners of a big, nearly empty square. It is the body of Pegasus, the flying horse.',
		find: 'Look high up for a large square with almost nothing inside it.'
	},
	{
		id: 'cassiopeia',
		name: 'Cassiopeia',
		anchor: 4427,
		lines: [[746, 3179], [3179, 4427], [4427, 6686], [6686, 8886]],
		rank: 6,
		what: 'Five stars in the shape of a wide letter W or M.',
		find: 'Face north and look for the zigzag.'
	},
	{
		id: 'spica',
		name: 'Spica',
		anchor: 65474,
		lines: [],
		rank: 7,
		what: 'A lone blue-white star, known in India as Chitra.',
		find: 'Carry on the curve from the Big Dipper through Arcturus.'
	},
	{
		id: 'fomalhaut',
		name: 'Fomalhaut',
		anchor: 113368,
		lines: [],
		rank: 7,
		what: 'A bright star with few others near it, so it is hard to mistake.',
		find: 'Look in the southern sky for a star on its own.'
	}
];
